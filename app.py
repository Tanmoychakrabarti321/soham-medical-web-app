"""Flask web application for the Pathoz laboratory information system."""

import json
import os
import secrets
import sys
import uuid
from datetime import datetime, timezone
from functools import lru_cache, wraps
from urllib.parse import urlsplit, urlunsplit

from dotenv import load_dotenv
from flask import (
    Flask,
    abort,
    flash,
    g,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.security import check_password_hash, generate_password_hash

from create_postgres_tables import (
    audit_logs,
    lab_orders,
    metadata,
    patients,
    staff_auth,
    staff_profiles,
)

load_dotenv()

DEPARTMENT_ID = "PGICH_PATH_HEM"
ROLES = ("technician", "junior_resident", "senior_resident", "consultant")
FULL_ACCESS_ROLES = ("junior_resident", "senior_resident", "consultant")
ORDER_STATUSES = (
    "registered",
    "collected",
    "received",
    "grossing",
    "staining",
    "in_analysis",
    "reporting",
    "pending_verification",
    "verified",
    "rejected",
)
SERVICE_CATEGORIES = ("hematology", "histopathology", "cytopathology", "clinical_pathology")
PANELS = ("cbc", "pbs", "coag", "special", "bma", "bmb", "histo", "cyto", "urine")
PANEL_SPECIMENS = {
    "cbc": ("EDTA",),
    "pbs": ("EDTA",),
    "coag": ("Citrate",),
    "special": ("EDTA", "ESR"),
    "bma": ("BM_Aspirate",),
    "bmb": ("BM_Biopsy",),
    "histo": ("Formalin",),
    "cyto": ("Cyto_Smear",),
    "urine": ("Urine",),
}


def create_app():
    app = Flask(__name__)
    app.config.update(
        SECRET_KEY=os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("FLASK_COOKIE_SECURE", "").lower() == "true",
        MAX_CONTENT_LENGTH=2 * 1024 * 1024,
    )

    @app.before_request
    def protect_requests():
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            sent_token = request.form.get("_csrf_token", "")
            session_token = session.get("_csrf_token", "")
            if not sent_token or not session_token or not secrets.compare_digest(
                sent_token, session_token
            ):
                abort(400, description="The form expired. Reload the page and try again.")

        g.user = None
        uid = session.get("uid")
        if uid:
            with get_engine().connect() as connection:
                g.user = connection.execute(
                    select(staff_profiles).where(
                        staff_profiles.c.uid == uid,
                        staff_profiles.c.active.is_(True),
                        staff_profiles.c.departmentId == DEPARTMENT_ID,
                    )
                ).mappings().first()
            if g.user is None:
                session.clear()

    @app.context_processor
    def template_context():
        if "_csrf_token" not in session:
            session["_csrf_token"] = secrets.token_urlsafe(32)
        return {
            "csrf_token": session["_csrf_token"],
            "department_id": DEPARTMENT_ID,
            "full_access_roles": FULL_ACCESS_ROLES,
        }

    @app.after_request
    def add_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Cache-Control"] = "no-store"
        if request.is_secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response

    @app.errorhandler(SQLAlchemyError)
    def database_error(error):
        app.logger.exception("Database operation failed", exc_info=error)
        return (
            render_template(
                "error.html",
                title="Database unavailable",
                message=(
                    "The database operation failed. Confirm DATABASE_URL, network access, "
                    "and PostgreSQL permissions, then check the application logs."
                ),
            ),
            503,
        )

    @app.errorhandler(RuntimeError)
    def configuration_error(error):
        app.logger.error("Application configuration error: %s", error)
        return (
            render_template(
                "error.html",
                title="Configuration required",
                message=str(error),
            ),
            503,
        )

    @app.errorhandler(500)
    def internal_error(error):
        app.logger.exception("Unhandled application error", exc_info=error)
        return (
            render_template(
                "error.html",
                title="Application error",
                message="The request could not be completed. Check the application logs.",
            ),
            500,
        )

    def login_required(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if g.user is None:
                return redirect(url_for("login", next=request.path))
            return view(*args, **kwargs)

        return wrapped

    def roles_required(*roles):
        def decorator(view):
            @wraps(view)
            def wrapped(*args, **kwargs):
                if g.user is None:
                    return redirect(url_for("login", next=request.path))
                if g.user["role"] not in roles:
                    abort(403)
                return view(*args, **kwargs)

            return wrapped

        return decorator

    @app.get("/login")
    def login():
        if g.user is not None:
            return redirect(url_for("dashboard"))
        return render_template("login.html")

    @app.post("/login")
    def login_post():
        username = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        with get_engine().connect() as connection:
            row = connection.execute(
                select(staff_auth, staff_profiles)
                .join(staff_profiles, staff_auth.c.uid == staff_profiles.c.uid)
                .where(staff_auth.c.username == username)
            ).mappings().first()

        if (
            row is None
            or not check_password_hash(row["passwordHash"], password)
            or not row["active"]
            or row["departmentId"] != DEPARTMENT_ID
        ):
            flash("Invalid username or password, or this account is inactive.", "error")
            return render_template("login.html"), 401

        session.clear()
        session["uid"] = row["uid"]
        session["_csrf_token"] = secrets.token_urlsafe(32)
        return redirect(safe_next_url(request.args.get("next")) or url_for("dashboard"))

    @app.post("/logout")
    @login_required
    def logout():
        session.clear()
        flash("You have been signed out.", "success")
        return redirect(url_for("login"))

    @app.get("/register")
    def register():
        if g.user is not None:
            return redirect(url_for("dashboard"))
        return render_template("register.html")

    @app.post("/register")
    def register_post():
        username = request.form.get("username", "").strip().lower()
        display_name = clean_text(request.form.get("displayName"), 120)
        password = request.form.get("password", "")
        if not username or len(username) > 80 or any(char.isspace() for char in username):
            flash("Use a username of up to 80 characters without spaces.", "error")
            return render_template("register.html"), 400
        if len(password) < 12:
            flash("Password must be at least 12 characters.", "error")
            return render_template("register.html"), 400
        if not display_name:
            flash("Enter your display name.", "error")
            return render_template("register.html"), 400

        uid = new_id("STF")
        now = utc_now()
        try:
            with get_engine().begin() as connection:
                connection.execute(
                    staff_profiles.insert().values(
                        uid=uid,
                        departmentId=DEPARTMENT_ID,
                        displayName=display_name,
                        role="technician",
                        designation="Laboratory Technician",
                        employeeId="",
                        medicalRegNo="",
                        unitSection="Sample Collection & Reports Desk",
                        shift="Day Duty (08:00-16:00)",
                        contactExtension="",
                        isManagedProfile=False,
                        active=True,
                        roleSetToJrV1=False,
                        createdAt=now,
                        updatedAt=now,
                    )
                )
                connection.execute(
                    staff_auth.insert().values(
                        uid=uid,
                        username=username,
                        passwordHash=generate_password_hash(password),
                        createdAt=now,
                    )
                )
        except IntegrityError:
            flash("That username is already in use.", "error")
            return render_template("register.html"), 409

        flash("Account created. Sign in to continue.", "success")
        return redirect(url_for("login"))

    @app.get("/")
    @login_required
    def dashboard():
        with get_engine().connect() as connection:
            patient_count = connection.execute(
                select(func.count())
                .select_from(patients)
                .where(patients.c.departmentId == DEPARTMENT_ID)
            ).scalar_one()
            order_rows = connection.execute(
                select(lab_orders)
                .where(lab_orders.c.departmentId == DEPARTMENT_ID)
                .order_by(lab_orders.c.orderedAt.desc())
                .limit(8)
            ).mappings().all()
            audit_rows = []
            if g.user["role"] in FULL_ACCESS_ROLES:
                audit_rows = connection.execute(
                    select(audit_logs)
                    .where(audit_logs.c.departmentId == DEPARTMENT_ID)
                    .order_by(audit_logs.c.createdAt.desc())
                    .limit(6)
                ).mappings().all()
        return render_template(
            "dashboard.html",
            patient_count=patient_count,
            recent_orders=order_rows,
            recent_audit=audit_rows,
        )

    @app.get("/patients")
    @login_required
    def patients_list():
        search = clean_text(request.args.get("q"), 100)
        statement = select(patients).where(patients.c.departmentId == DEPARTMENT_ID)
        if search:
            term = f"%{search}%"
            statement = statement.where(
                patients.c.fullName.ilike(term)
                | patients.c.uhid.ilike(term)
                | patients.c.ward.ilike(term)
            )
        with get_engine().connect() as connection:
            rows = connection.execute(
                statement.order_by(patients.c.createdAt.desc()).limit(200)
            ).mappings().all()
        return render_template("patients.html", patients=rows, search=search)

    @app.route("/patients/new", methods=["GET", "POST"])
    @login_required
    def patient_new():
        if request.method == "GET":
            return render_template("patient_form.html")

        try:
            patient_data = get_patient_form_data()
        except ValueError as error:
            flash(str(error), "error")
            return render_template("patient_form.html"), 400

        patient_id = new_id("PAT")
        now = utc_now()
        with get_engine().begin() as connection:
            connection.execute(
                patients.insert().values(
                    id=patient_id,
                    departmentId=DEPARTMENT_ID,
                    **patient_data,
                    createdByUid=g.user["uid"],
                    createdAt=now,
                    updatedAt=now,
                )
            )
        flash("Patient record created.", "success")
        return redirect(url_for("patients_list"))

    @app.get("/orders")
    @login_required
    def orders_list():
        status_filter = request.args.get("status", "")
        search = clean_text(request.args.get("q"), 100)
        statement = select(lab_orders).where(lab_orders.c.departmentId == DEPARTMENT_ID)
        if status_filter in ORDER_STATUSES:
            statement = statement.where(lab_orders.c.status == status_filter)
        if search:
            term = f"%{search}%"
            statement = statement.where(
                lab_orders.c.accessionId.ilike(term)
                | lab_orders.c.patientId.ilike(term)
            )
        with get_engine().connect() as connection:
            rows = connection.execute(
                statement.order_by(lab_orders.c.orderedAt.desc()).limit(200)
            ).mappings().all()
        return render_template(
            "orders.html",
            orders=rows,
            statuses=ORDER_STATUSES,
            status_filter=status_filter,
            search=search,
            page_title="Lab orders",
            page_subtitle="Accessioned pathology service requests.",
        )

    @app.get("/workbench")
    @roles_required(*FULL_ACCESS_ROLES)
    def workbench():
        workbench_statuses = ("received", "grossing", "staining", "in_analysis", "reporting")
        with get_engine().connect() as connection:
            rows = connection.execute(
                select(lab_orders)
                .where(
                    lab_orders.c.departmentId == DEPARTMENT_ID,
                    lab_orders.c.status.in_(workbench_statuses),
                )
                .order_by(lab_orders.c.orderedAt.desc())
                .limit(200)
            ).mappings().all()
        return render_template(
            "orders.html",
            orders=rows,
            statuses=ORDER_STATUSES,
            status_filter="",
            search="",
            page_title="Service workbench",
            page_subtitle="Received specimens and reports in progress.",
        )

    @app.get("/verification")
    @roles_required(*FULL_ACCESS_ROLES)
    def verification_queue():
        with get_engine().connect() as connection:
            rows = connection.execute(
                select(lab_orders)
                .where(
                    lab_orders.c.departmentId == DEPARTMENT_ID,
                    lab_orders.c.status == "pending_verification",
                )
                .order_by(lab_orders.c.completedAt.asc())
                .limit(200)
            ).mappings().all()
        return render_template(
            "orders.html",
            orders=rows,
            statuses=ORDER_STATUSES,
            status_filter="pending_verification",
            search="",
            page_title="Verification queue",
            page_subtitle="Reports awaiting sign-off.",
        )

    @app.route("/orders/new", methods=["GET", "POST"])
    @login_required
    def order_new():
        with get_engine().connect() as connection:
            patient_rows = connection.execute(
                select(patients)
                .where(patients.c.departmentId == DEPARTMENT_ID)
                .order_by(patients.c.createdAt.desc())
                .limit(200)
            ).mappings().all()

        if request.method == "GET":
            return render_template(
                "order_form.html", patients=patient_rows, panels=PANELS, services=SERVICE_CATEGORIES
            )

        patient_id = request.form.get("patientId", "")
        service = request.form.get("serviceCategory", "")
        priority = request.form.get("priority", "")
        selected_panels = [panel for panel in request.form.getlist("requestedPanels") if panel in PANELS]
        patient = next((row for row in patient_rows if row["id"] == patient_id), None)
        if not patient or service not in SERVICE_CATEGORIES or priority not in ("routine", "stat"):
            flash("Choose a valid patient, service, and priority.", "error")
            return render_template(
                "order_form.html", patients=patient_rows, panels=PANELS, services=SERVICE_CATEGORIES
            ), 400
        if not selected_panels:
            flash("Choose at least one requested panel.", "error")
            return render_template(
                "order_form.html", patients=patient_rows, panels=PANELS, services=SERVICE_CATEGORIES
            ), 400

        now = utc_now()
        collected = request.form.get("markCollectedNow") == "on"
        specimens = list(
            dict.fromkeys(specimen for panel in selected_panels for specimen in PANEL_SPECIMENS[panel])
        )
        order_id = new_id("ORD")
        accession = generate_accession(service, selected_panels)
        snapshot = {
            "uhid": patient["uhid"],
            "fullName": patient["fullName"],
            "ageValue": patient["ageValue"],
            "ageUnit": patient["ageUnit"],
            "ageGroup": patient["ageGroup"],
            "sex": patient["sex"],
            "ward": patient["ward"],
            "referringDoctor": patient["referringDoctor"],
        }
        with get_engine().begin() as connection:
            connection.execute(
                lab_orders.insert().values(
                    id=order_id,
                    departmentId=DEPARTMENT_ID,
                    serviceCategory=service,
                    accessionId=accession,
                    patientId=patient_id,
                    patientSnapshot=snapshot,
                    priority=priority,
                    requestedPanels=selected_panels,
                    specimenTypes=specimens,
                    status="collected" if collected else "registered",
                    rejectionReason="",
                    clinicalHistory=clean_text(request.form.get("clinicalHistory"), 1000),
                    workflowMeta={},
                    results={},
                    criticalAlert={
                        "hasCritical": False,
                        "flaggedSummary": "",
                        "notifiedTo": "",
                        "notifiedAt": "",
                        "notes": "",
                    },
                    verificationCode="PGV-" + secrets.token_hex(4).upper(),
                    verifiedByUid="",
                    verifiedByName="",
                    verifiedByDesignation="",
                    verifiedByRegNo="",
                    secondVerifiedByUid="",
                    secondVerifiedByName="",
                    secondVerifiedByDesignation="",
                    secondVerifiedByRegNo="",
                    dispatchedAt=None,
                    dispatchedByName="",
                    dispatchedTo="",
                    createdByUid=g.user["uid"],
                    orderedAt=now,
                    collectedAt=now if collected else None,
                    receivedAt=None,
                    grossedAt=None,
                    stainedAt=None,
                    completedAt=None,
                    verifiedAt=None,
                    secondVerifiedAt=None,
                    updatedAt=now,
                )
            )
            insert_audit(
                connection,
                g.user,
                order_id,
                accession,
                "ORDER_CREATED",
                f"Created {service} order for {patient['fullName']} ({patient['uhid']}).",
            )
        flash(f"Order {accession} created.", "success")
        return redirect(url_for("order_detail", order_id=order_id))

    @app.get("/orders/<order_id>")
    @login_required
    def order_detail(order_id):
        with get_engine().connect() as connection:
            order = connection.execute(
                select(lab_orders).where(
                    lab_orders.c.id == order_id,
                    lab_orders.c.departmentId == DEPARTMENT_ID,
                )
            ).mappings().first()
            if order is None:
                abort(404)
            logs = []
            if g.user["role"] in FULL_ACCESS_ROLES:
                logs = connection.execute(
                    select(audit_logs)
                    .where(audit_logs.c.orderId == order_id)
                    .order_by(audit_logs.c.createdAt.desc())
                ).mappings().all()
        return render_template("order_detail.html", order=order, logs=logs)

    @app.post("/orders/<order_id>/status")
    @login_required
    def order_status(order_id):
        next_status = request.form.get("status", "")
        reason = clean_text(request.form.get("rejectionReason"), 300)
        now = utc_now()
        with get_engine().begin() as connection:
            order = connection.execute(
                select(lab_orders)
                .where(lab_orders.c.id == order_id, lab_orders.c.departmentId == DEPARTMENT_ID)
                .with_for_update()
            ).mappings().first()
            if order is None:
                abort(404)
            if g.user["role"] == "technician":
                if (
                    order["status"] not in ("registered", "collected")
                    or next_status not in ("collected", "received", "rejected")
                ):
                    abort(403)
            elif order["status"] in ("verified", "rejected", "pending_verification"):
                abort(400, description="This order must be handled through verification or dispatch.")
            elif next_status not in (
                "collected",
                "received",
                "grossing",
                "staining",
                "in_analysis",
                "reporting",
                "rejected",
            ):
                abort(403)
            if next_status == "rejected" and not reason:
                reason = "Sample rejected"
            values = {"status": next_status, "updatedAt": now}
            if next_status == "collected":
                values["collectedAt"] = now
            elif next_status == "received":
                values["collectedAt"] = order["collectedAt"] or now
                values["receivedAt"] = now
            elif next_status in ("grossing", "staining", "in_analysis", "reporting"):
                values["collectedAt"] = order["collectedAt"] or now
                values["receivedAt"] = order["receivedAt"] or now
                if next_status == "grossing":
                    values["grossedAt"] = now
                if next_status == "staining":
                    values["stainedAt"] = now
            elif next_status == "rejected":
                values["rejectionReason"] = reason
            connection.execute(
                lab_orders.update().where(lab_orders.c.id == order_id).values(**values)
            )
            insert_audit(
                connection,
                g.user,
                order_id,
                order["accessionId"],
                f"STATUS_{next_status.upper()}",
                f"Transitioned sample to {next_status.replace('_', ' ')}.",
            )
        flash("Order status updated.", "success")
        return redirect(url_for("order_detail", order_id=order_id))

    @app.post("/orders/<order_id>/results")
    @roles_required(*FULL_ACCESS_ROLES)
    def order_results(order_id):
        try:
            results = json.loads(request.form.get("results", "{}"))
            workflow = json.loads(request.form.get("workflowMeta", "{}"))
            critical = json.loads(request.form.get("criticalAlert", "{}"))
            if not all(isinstance(value, dict) for value in (results, workflow, critical)):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            flash("Results, workflow, and critical alert must each be valid JSON objects.", "error")
            return redirect(url_for("order_detail", order_id=order_id))

        submit = request.form.get("submitForVerification") == "on"
        now = utc_now()
        with get_engine().begin() as connection:
            order = connection.execute(
                select(lab_orders)
                .where(lab_orders.c.id == order_id, lab_orders.c.departmentId == DEPARTMENT_ID)
                .with_for_update()
            ).mappings().first()
            if order is None:
                abort(404)
            if order["status"] in ("verified", "rejected"):
                abort(400, description="Released or rejected orders cannot be edited.")
            new_status = (
                "pending_verification"
                if submit
                else ("in_analysis" if order["serviceCategory"] == "hematology" else "reporting")
            )
            values = {
                "results": results,
                "workflowMeta": workflow,
                "criticalAlert": critical,
                "status": new_status if order["status"] != "verified" else "verified",
                "updatedAt": now,
            }
            if submit:
                values["completedAt"] = now
            connection.execute(
                lab_orders.update().where(lab_orders.c.id == order_id).values(**values)
            )
            insert_audit(
                connection,
                g.user,
                order_id,
                order["accessionId"],
                "SUBMITTED_FOR_VERIFICATION" if submit else "RESULTS_SAVED",
                "Submitted report for verification." if submit else "Saved report results.",
            )
        flash("Results saved.", "success")
        return redirect(url_for("order_detail", order_id=order_id))

    @app.post("/orders/<order_id>/verify")
    @roles_required(*FULL_ACCESS_ROLES)
    def order_verify(order_id):
        now = utc_now()
        with get_engine().begin() as connection:
            order = connection.execute(
                select(lab_orders)
                .where(lab_orders.c.id == order_id, lab_orders.c.departmentId == DEPARTMENT_ID)
                .with_for_update()
            ).mappings().first()
            if order is None:
                abort(404)
            if order["status"] != "pending_verification":
                abort(400, description="Only reports awaiting verification can be signed off.")
            is_histo = order["serviceCategory"] == "histopathology"
            if is_histo and g.user["role"] != "consultant":
                abort(403)
            if is_histo and order["verifiedByUid"] and order["verifiedByUid"] == g.user["uid"]:
                flash("A different consultant must provide the second sign-off.", "error")
                return redirect(url_for("order_detail", order_id=order_id))

            values = {"updatedAt": now, "completedAt": order["completedAt"] or now}
            action = "REPORT_VERIFIED"
            summary = f"Digitally verified report ({order['verificationCode']})."
            if is_histo and not order["verifiedByUid"]:
                values.update(
                    status="pending_verification",
                    verifiedAt=now,
                    verifiedByUid=g.user["uid"],
                    verifiedByName=g.user["displayName"],
                    verifiedByDesignation=g.user["designation"],
                    verifiedByRegNo=g.user["medicalRegNo"],
                )
                action = "REPORT_VERIFIED_1"
                summary = "First consultant verification recorded; awaiting second sign-off."
            elif is_histo:
                values.update(
                    status="verified",
                    secondVerifiedAt=now,
                    secondVerifiedByUid=g.user["uid"],
                    secondVerifiedByName=g.user["displayName"],
                    secondVerifiedByDesignation=g.user["designation"],
                    secondVerifiedByRegNo=g.user["medicalRegNo"],
                )
                action = "REPORT_VERIFIED_2"
                summary = f"Second consultant sign-off completed ({order['verificationCode']})."
            else:
                values.update(
                    status="verified",
                    verifiedAt=now,
                    verifiedByUid=g.user["uid"],
                    verifiedByName=g.user["displayName"],
                    verifiedByDesignation=g.user["designation"],
                    verifiedByRegNo=g.user["medicalRegNo"],
                )
            connection.execute(
                lab_orders.update().where(lab_orders.c.id == order_id).values(**values)
            )
            insert_audit(
                connection, g.user, order_id, order["accessionId"], action, summary
            )
        flash("Verification recorded.", "success")
        return redirect(url_for("order_detail", order_id=order_id))

    @app.post("/orders/<order_id>/dispatch")
    @login_required
    def order_dispatch(order_id):
        recipient = clean_text(request.form.get("dispatchedTo"), 120) or "Ward / Patient Attendant"
        now = utc_now()
        with get_engine().begin() as connection:
            order = connection.execute(
                select(lab_orders)
                .where(lab_orders.c.id == order_id, lab_orders.c.departmentId == DEPARTMENT_ID)
                .with_for_update()
            ).mappings().first()
            if order is None:
                abort(404)
            if order["status"] != "verified":
                abort(400, description="Only verified reports can be dispatched.")
            connection.execute(
                lab_orders.update()
                .where(lab_orders.c.id == order_id)
                .values(
                    dispatchedAt=now,
                    dispatchedByName=g.user["displayName"],
                    dispatchedTo=recipient,
                    updatedAt=now,
                )
            )
            insert_audit(
                connection,
                g.user,
                order_id,
                order["accessionId"],
                "REPORT_DISPATCHED",
                f"Dispatched verified report to {recipient}.",
            )
        flash("Dispatch recorded.", "success")
        return redirect(url_for("order_detail", order_id=order_id))

    @app.get("/reports")
    @login_required
    def reports():
        with get_engine().connect() as connection:
            rows = connection.execute(
                select(lab_orders)
                .where(
                    lab_orders.c.departmentId == DEPARTMENT_ID,
                    lab_orders.c.status == "verified",
                )
                .order_by(lab_orders.c.verifiedAt.desc())
                .limit(200)
            ).mappings().all()
        return render_template("reports.html", orders=rows)

    @app.get("/audit")
    @roles_required(*FULL_ACCESS_ROLES)
    def audit():
        with get_engine().connect() as connection:
            rows = connection.execute(
                select(audit_logs)
                .where(audit_logs.c.departmentId == DEPARTMENT_ID)
                .order_by(audit_logs.c.createdAt.desc())
                .limit(200)
            ).mappings().all()
        return render_template("audit.html", logs=rows)

    @app.get("/staff")
    @roles_required("consultant")
    def staff_list():
        with get_engine().connect() as connection:
            rows = connection.execute(
                select(staff_profiles, staff_auth.c.username)
                .outerjoin(staff_auth, staff_profiles.c.uid == staff_auth.c.uid)
                .where(staff_profiles.c.departmentId == DEPARTMENT_ID)
                .order_by(staff_profiles.c.displayName)
            ).mappings().all()
        return render_template("staff.html", staff=rows, roles=ROLES)

    @app.post("/staff/<uid>/role")
    @roles_required("consultant")
    def staff_update(uid):
        role = request.form.get("role", "")
        active = request.form.get("active") == "on"
        if role not in ROLES:
            abort(400)
        with get_engine().begin() as connection:
            result = connection.execute(
                staff_profiles.update()
                .where(
                    staff_profiles.c.uid == uid,
                    staff_profiles.c.departmentId == DEPARTMENT_ID,
                )
                .values(role=role, active=active, updatedAt=utc_now())
            )
            if not result.rowcount:
                abort(404)
        flash("Staff account updated.", "success")
        return redirect(url_for("staff_list"))

    @app.cli.command("init-db")
    def init_db_command():
        """Create missing tables and optionally provision the first consultant account."""
        try:
            metadata.create_all(get_engine())
            provision_bootstrap_admin()
        except (SQLAlchemyError, RuntimeError) as error:
            app.logger.exception("Database initialization failed")
            sys.exit(f"Database initialization failed: {error}")
        print("Database tables are ready.")

    return app


def get_engine():
    return _engine_from_url(normalize_database_url(os.environ.get("DATABASE_URL", "")))


@lru_cache(maxsize=2)
def _engine_from_url(database_url):
    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Set it to the rotated PostgreSQL connection string."
        )
    connect_args = (
        {"prepare_threshold": None}
        if database_url.startswith("postgresql+psycopg://")
        else {}
    )
    return create_engine(database_url, pool_pre_ping=True, connect_args=connect_args)


def normalize_database_url(database_url):
    value = database_url.strip()
    if value.startswith("postgres://"):
        return "postgresql+psycopg://" + value[len("postgres://") :]
    if value.startswith("postgresql://"):
        return "postgresql+psycopg://" + value[len("postgresql://") :]
    return value


def provision_bootstrap_admin():
    username = os.environ.get("BOOTSTRAP_ADMIN_USERNAME", "").strip().lower()
    password = os.environ.get("BOOTSTRAP_ADMIN_PASSWORD", "")
    if not username and not password:
        return
    if not username or len(username) > 80 or len(password) < 12:
        raise RuntimeError(
            "Set both BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD "
            "(at least 12 characters) to provision the first consultant."
        )

    now = utc_now()
    with get_engine().begin() as connection:
        existing = connection.execute(
            select(staff_auth.c.uid).where(staff_auth.c.username == username)
        ).first()
        if existing:
            profile = connection.execute(
                select(staff_profiles.c.role).where(staff_profiles.c.uid == existing.uid)
            ).first()
            if profile is None or profile.role != "consultant":
                raise RuntimeError(
                    "The bootstrap username exists but is not a consultant. "
                    "Use a new username or promote the account through an authorized process."
                )
            return

        uid = new_id("STF")
        connection.execute(
            staff_profiles.insert().values(
                uid=uid,
                departmentId=DEPARTMENT_ID,
                displayName=os.environ.get("BOOTSTRAP_ADMIN_NAME", "Department Administrator")[:120],
                role="consultant",
                designation="Consultant Pathologist",
                employeeId="",
                medicalRegNo="",
                unitSection="Department Administration",
                shift="",
                contactExtension="",
                isManagedProfile=True,
                active=True,
                roleSetToJrV1=False,
                createdAt=now,
                updatedAt=now,
            )
        )
        connection.execute(
            staff_auth.insert().values(
                uid=uid,
                username=username,
                passwordHash=generate_password_hash(password),
                createdAt=now,
            )
        )


def clean_text(value, max_length):
    return (value or "").strip()[:max_length]


def new_id(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:12].upper()}"


def utc_now():
    return datetime.now(timezone.utc)


def safe_next_url(value):
    if not value:
        return None
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc or not value.startswith("/"):
        return None
    return urlunsplit(("", "", parsed.path, parsed.query, ""))


def get_patient_form_data():
    name = clean_text(request.form.get("fullName"), 120)
    age_unit = request.form.get("ageUnit", "")
    sex = request.form.get("sex", "")
    ward = clean_text(request.form.get("ward"), 80)
    if not name or age_unit not in ("days", "months", "years") or sex not in ("Male", "Female", "Other"):
        raise ValueError("Enter a name and choose valid age unit and sex.")
    try:
        age_value = float(request.form.get("ageValue", ""))
    except ValueError as error:
        raise ValueError("Age must be a number.") from error
    if age_value < 0 or age_value > 150:
        raise ValueError("Age must be between 0 and 150.")

    age_group = compute_age_group(age_value, age_unit, sex)
    return {
        "uhid": clean_text(request.form.get("uhid"), 40) or new_uhid(),
        "fullName": name,
        "ageValue": age_value,
        "ageUnit": age_unit,
        "ageGroup": age_group,
        "sex": sex,
        "ward": ward,
        "referringDoctor": clean_text(request.form.get("referringDoctor"), 120),
        "contactPhone": clean_text(request.form.get("contactPhone"), 24),
    }


def compute_age_group(age_value, age_unit, sex):
    age_years = age_value
    if age_unit == "days":
        if age_value <= 28:
            return "neonate"
        age_years = age_value / 365.25
    elif age_unit == "months":
        if age_value < 1:
            return "neonate"
        if age_value <= 12:
            return "infant"
        age_years = age_value / 12
    if age_years < 1 / 12:
        return "neonate"
    if age_years < 1:
        return "infant"
    if age_years < 6:
        return "child_1_6"
    if age_years <= 12:
        return "child_6_12"
    return "adult_female" if sex == "Female" else "adult_male"


def new_uhid():
    year = datetime.now().year % 100
    return f"PGICH-{year:02d}-{secrets.randbelow(90000) + 10000}"


def generate_accession(service, panels):
    year = datetime.now().year
    short_year = year % 100
    number = secrets.randbelow(8999) + 1000
    if service == "histopathology" or "bmb" in panels:
        return f"H-{number}-{year}"
    if "bma" in panels:
        return f"BM-{number}-{year}"
    if service == "cytopathology":
        return f"CYT-{short_year:02d}-{number}"
    if service == "clinical_pathology":
        return f"CP-{short_year:02d}-{number}"
    return f"HEM-{short_year:02d}-{secrets.randbelow(89999) + 10000}"


def insert_audit(connection, actor, order_id, accession_id, action, summary):
    connection.execute(
        audit_logs.insert().values(
            id=new_id("AUD"),
            departmentId=DEPARTMENT_ID,
            orderId=order_id,
            accessionId=clean_text(accession_id, 40),
            action=clean_text(action, 80),
            summary=clean_text(summary, 300),
            actorUid=actor["uid"],
            actorName=clean_text(actor["displayName"], 120),
            actorRole=actor["role"],
            createdAt=utc_now(),
        )
    )


app = create_app()


if __name__ == "__main__":
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("FLASK_DEBUG", "").lower() == "true",
    )
