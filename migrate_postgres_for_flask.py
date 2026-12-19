"""Safely add the Flask authentication table to an existing Pathoz PostgreSQL schema.

Run with:
    python .\\migrate_postgres_for_flask.py

The script reads DATABASE_URL from the environment or a local .env file. It validates
the existing Flask tables and only creates staff_auth if it is missing.
"""

import os
import sys

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import SQLAlchemyError

from create_postgres_tables import metadata, staff_auth


load_dotenv()

REQUIRED_COLUMNS = {
    "staff_profiles": {
        "uid",
        "departmentId",
        "displayName",
        "role",
        "designation",
        "employeeId",
        "medicalRegNo",
        "unitSection",
        "shift",
        "contactExtension",
        "isManagedProfile",
        "active",
        "roleSetToJrV1",
        "createdAt",
        "updatedAt",
    },
    "patients": {
        "id",
        "departmentId",
        "uhid",
        "fullName",
        "ageValue",
        "ageUnit",
        "ageGroup",
        "sex",
        "ward",
        "referringDoctor",
        "contactPhone",
        "createdByUid",
        "createdAt",
        "updatedAt",
    },
    "lab_orders": {
        "id",
        "departmentId",
        "serviceCategory",
        "accessionId",
        "patientId",
        "patientSnapshot",
        "priority",
        "requestedPanels",
        "specimenTypes",
        "status",
        "rejectionReason",
        "clinicalHistory",
        "workflowMeta",
        "results",
        "criticalAlert",
        "verificationCode",
        "verifiedByUid",
        "verifiedByName",
        "verifiedByDesignation",
        "verifiedByRegNo",
        "secondVerifiedByUid",
        "secondVerifiedByName",
        "secondVerifiedByDesignation",
        "secondVerifiedByRegNo",
        "dispatchedAt",
        "dispatchedByName",
        "dispatchedTo",
        "createdByUid",
        "orderedAt",
        "collectedAt",
        "receivedAt",
        "grossedAt",
        "stainedAt",
        "completedAt",
        "verifiedAt",
        "secondVerifiedAt",
        "updatedAt",
    },
    "audit_logs": {
        "id",
        "departmentId",
        "orderId",
        "accessionId",
        "action",
        "summary",
        "actorUid",
        "actorName",
        "actorRole",
        "createdAt",
    },
}


def get_database_url():
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        sys.exit("Set DATABASE_URL to your rotated PostgreSQL connection string.")
    if database_url.startswith("postgres://"):
        return "postgresql+psycopg://" + database_url[len("postgres://") :]
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url[len("postgresql://") :]
    if not database_url.startswith("postgresql+psycopg://"):
        sys.exit("DATABASE_URL must use PostgreSQL with the psycopg driver.")
    return database_url


def validate_existing_schema(connection):
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    missing_tables = sorted(set(REQUIRED_COLUMNS) - tables)
    if missing_tables:
        raise RuntimeError(
            "Required Flask tables are missing: "
            + ", ".join(missing_tables)
            + ". No migration changes were made."
        )

    missing_by_table = {}
    for table_name, required in REQUIRED_COLUMNS.items():
        existing = {column["name"] for column in inspector.get_columns(table_name)}
        missing = sorted(required - existing)
        if missing:
            missing_by_table[table_name] = missing

    if missing_by_table:
        details = "; ".join(
            f"{table}: {', '.join(columns)}"
            for table, columns in sorted(missing_by_table.items())
        )
        raise RuntimeError(
            "Existing tables do not match the Flask schema: "
            + details
            + ". No migration changes were made; back up the database and review the schema."
        )


def validate_auth_table(connection):
    inspector = inspect(connection)
    columns = {column["name"] for column in inspector.get_columns("staff_auth")}
    expected = {"uid", "username", "passwordHash", "createdAt"}
    missing = sorted(expected - columns)
    if missing:
        raise RuntimeError(
            "staff_auth already exists but is incomplete; missing columns: "
            + ", ".join(missing)
            + ". No existing data was changed."
        )

    unique_sets = {
        tuple(constraint.get("column_names") or [])
        for constraint in inspector.get_unique_constraints("staff_auth")
    }
    if ("username",) not in unique_sets:
        raise RuntimeError(
            "staff_auth exists without a unique username constraint. "
            "Resolve duplicate usernames before changing it."
        )


def main():
    engine = create_engine(
        get_database_url(),
        pool_pre_ping=True,
        connect_args={"prepare_threshold": None},
    )
    try:
        with engine.begin() as connection:
            validate_existing_schema(connection)
            existing_tables = set(inspect(connection).get_table_names())
            if "staff_auth" not in existing_tables:
                metadata.create_all(connection, tables=[staff_auth], checkfirst=True)
                print("Created staff_auth for Flask password authentication.")
            else:
                validate_auth_table(connection)
                print("staff_auth already exists; no table changes were needed.")

            validate_auth_table(connection)
    except (RuntimeError, SQLAlchemyError) as error:
        print(f"PostgreSQL Flask migration failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
    finally:
        engine.dispose()

    print("Existing application tables validated; no existing data was modified.")


if __name__ == "__main__":
    main()
