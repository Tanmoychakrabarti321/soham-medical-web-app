"""Create the Pathoz application tables in PostgreSQL.

Install dependencies with:
    python -m pip install "SQLAlchemy>=2.0" "psycopg[binary]>=3.1"

Set DATABASE_URL to the PostgreSQL connection string before running this file.
"""

import os
import sys

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    JSON,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    column,
    create_engine,
    func,
)


metadata = MetaData()

staff_profiles = Table(
    "staff_profiles",
    metadata,
    Column("uid", String(128), primary_key=True),
    Column("departmentId", String(64), nullable=False, index=True),
    Column("displayName", String(120), nullable=False),
    Column("role", String(32), nullable=False),
    Column("designation", String(120), nullable=False),
    Column("employeeId", String(48)),
    Column("medicalRegNo", String(64), nullable=False),
    Column("unitSection", String(80)),
    Column("shift", String(40)),
    Column("contactExtension", String(32)),
    Column("isManagedProfile", Boolean, nullable=False, default=False),
    Column("active", Boolean, nullable=False, default=True),
    Column("roleSetToJrV1", Boolean, nullable=False, default=False),
    Column("createdAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("updatedAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint(
        column("role").in_(("technician", "junior_resident", "senior_resident", "consultant")),
        name="ck_staff_profiles_role",
    ),
)

staff_private_info = Table(
    "staff_private_info",
    metadata,
    Column("uid", String(128), primary_key=True),
    Column("email", String(200)),
    Column("phoneNumber", String(32)),
    Column("updatedAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

staff_auth = Table(
    "staff_auth",
    metadata,
    Column("uid", String(128), ForeignKey("staff_profiles.uid", ondelete="CASCADE"), primary_key=True),
    Column("username", String(80), nullable=False),
    Column("passwordHash", String(255), nullable=False),
    Column("createdAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    UniqueConstraint("username", name="uq_staff_auth_username"),
)

patients = Table(
    "patients",
    metadata,
    Column("id", String(128), primary_key=True),
    Column("departmentId", String(64), nullable=False),
    Column("uhid", String(40), nullable=False),
    Column("fullName", String(120), nullable=False),
    Column("ageValue", Float, nullable=False),
    Column("ageUnit", String(16), nullable=False),
    Column("ageGroup", String(32), nullable=False),
    Column("sex", String(16), nullable=False),
    Column("ward", String(80), nullable=False),
    Column("referringDoctor", String(120), nullable=False),
    Column("contactPhone", String(24), nullable=False),
    Column("createdByUid", String(128), nullable=False),
    Column("createdAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("updatedAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint(
        column("ageUnit").in_(("days", "months", "years")),
        name="ck_patients_age_unit",
    ),
    CheckConstraint(
        column("ageGroup").in_(
            ("neonate", "infant", "child_1_6", "child_6_12", "adult_male", "adult_female")
        ),
        name="ck_patients_age_group",
    ),
    CheckConstraint(column("sex").in_(("Male", "Female", "Other")), name="ck_patients_sex"),
)
Index("ix_patients_department_created", patients.c.departmentId, patients.c.createdAt)
Index("ix_patients_uhid", patients.c.uhid)

lab_orders = Table(
    "lab_orders",
    metadata,
    Column("id", String(128), primary_key=True),
    Column("departmentId", String(64), nullable=False),
    Column("serviceCategory", String(32)),
    Column("accessionId", String(40), nullable=False),
    Column("patientId", String(128), nullable=False),
    Column("patientSnapshot", JSON, nullable=False),
    Column("priority", String(16), nullable=False),
    Column("requestedPanels", JSON, nullable=False),
    Column("specimenTypes", JSON, nullable=False),
    Column("status", String(32), nullable=False),
    Column("rejectionReason", String(300), nullable=False, default=""),
    Column("clinicalHistory", String(1000), nullable=False, default=""),
    Column("workflowMeta", JSON, nullable=False),
    Column("results", JSON, nullable=False),
    Column("criticalAlert", JSON, nullable=False),
    Column("verificationCode", String(32), nullable=False),
    Column("verifiedByUid", String(128), nullable=False, default=""),
    Column("verifiedByName", String(120), nullable=False, default=""),
    Column("verifiedByDesignation", String(120), nullable=False, default=""),
    Column("verifiedByRegNo", String(64), nullable=False, default=""),
    Column("secondVerifiedByUid", String(128)),
    Column("secondVerifiedByName", String(120)),
    Column("secondVerifiedByDesignation", String(120)),
    Column("secondVerifiedByRegNo", String(64)),
    Column("dispatchedAt", DateTime(timezone=True)),
    Column("dispatchedByName", String(120)),
    Column("dispatchedTo", String(120)),
    Column("createdByUid", String(128), nullable=False),
    Column("orderedAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("collectedAt", DateTime(timezone=True)),
    Column("receivedAt", DateTime(timezone=True)),
    Column("grossedAt", DateTime(timezone=True)),
    Column("stainedAt", DateTime(timezone=True)),
    Column("completedAt", DateTime(timezone=True)),
    Column("verifiedAt", DateTime(timezone=True)),
    Column("secondVerifiedAt", DateTime(timezone=True)),
    Column("updatedAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint(
        column("serviceCategory").is_(None)
        | column("serviceCategory").in_(
            ("hematology", "histopathology", "cytopathology", "clinical_pathology")
        ),
        name="ck_lab_orders_service_category",
    ),
    CheckConstraint(
        column("priority").in_(("routine", "stat")),
        name="ck_lab_orders_priority",
    ),
    CheckConstraint(
        column("status").in_(
            (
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
        ),
        name="ck_lab_orders_status",
    ),
)
Index("ix_lab_orders_department_ordered", lab_orders.c.departmentId, lab_orders.c.orderedAt)
Index("ix_lab_orders_accession", lab_orders.c.accessionId)
Index("ix_lab_orders_patient", lab_orders.c.patientId)

audit_logs = Table(
    "audit_logs",
    metadata,
    Column("id", String(128), primary_key=True),
    Column("departmentId", String(64), nullable=False),
    Column("orderId", String(128), nullable=False),
    Column("accessionId", String(40), nullable=False),
    Column("action", String(80), nullable=False),
    Column("summary", String(300), nullable=False),
    Column("actorUid", String(128), nullable=False),
    Column("actorName", String(120), nullable=False),
    Column("actorRole", String(32), nullable=False),
    Column("createdAt", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint(
        column("actorRole").in_(
            ("technician", "junior_resident", "senior_resident", "consultant")
        ),
        name="ck_audit_logs_actor_role",
    ),
)
Index("ix_audit_logs_department_created", audit_logs.c.departmentId, audit_logs.c.createdAt)
Index("ix_audit_logs_order", audit_logs.c.orderId)


def main():
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        sys.exit("Set DATABASE_URL to your PostgreSQL connection string before running.")

    if database_url.startswith("postgres://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgres://") :]
    elif database_url.startswith("postgresql://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgresql://") :]

    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        metadata.create_all(engine)
    finally:
        engine.dispose()
    print("PostgreSQL tables created (existing tables were left unchanged).")


if __name__ == "__main__":
    main()
