"""Create (or reset the password of) an admin account. Admins cannot sign up from the website.

Usage:  .venv\Scripts\python tools\create_admin.py admin@example.com
        (asks for the password; set PMIS_DB to use another database file)
"""
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from werkzeug.security import generate_password_hash  # noqa: E402

from db import DB_NAME, get_connection, initialize_database  # noqa: E402


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    email = sys.argv[1].strip().lower()
    if sys.stdin.isatty():
        password = getpass.getpass("New admin password (min 6 characters): ")
        repeat = getpass.getpass("Repeat password: ")
    else:  # piped input (scripts/tests): first line = password, second line = repeat
        lines = sys.stdin.read().splitlines() + ["", ""]
        password, repeat = lines[0], lines[1]
    if len(password) < 6:
        sys.exit("Password too short.")
    if password != repeat:
        sys.exit("Passwords do not match.")
    print(f"Database: {DB_NAME}")
    initialize_database()
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT id, role FROM users WHERE email=?", (email,))
    row = cur.fetchone()
    if row and row["role"] != "admin":
        sys.exit(f"{email} already belongs to a {row['role']} account.")
    if row:
        cur.execute("UPDATE users SET password=? WHERE id=?", (generate_password_hash(password), row["id"]))
        print("Admin password updated.")
    else:
        cur.execute(
            "INSERT INTO users (role, email, password, display_name) VALUES ('admin', ?, ?, 'Scheme admin')",
            (email, generate_password_hash(password)),
        )
        print("Admin account created.")
    conn.commit()
    conn.close()


if __name__ == "__main__":
    main()
