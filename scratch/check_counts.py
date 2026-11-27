import sqlite3
import json

conn = sqlite3.connect('db/custom.db')
cursor = conn.cursor()
cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
tables = [r[0] for r in cursor.fetchall()]
print("Tables in custom.db:")
for t in tables:
    try:
        cursor.execute(f'SELECT COUNT(*) FROM "{t}";')
        print(f"  {t}: {cursor.fetchone()[0]}")
    except Exception as e:
        print(f"  {t}: error {e}")
