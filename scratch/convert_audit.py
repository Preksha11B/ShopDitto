with open('audit-report.json', 'r', encoding='utf-16') as f, open('scratch/audit_utf8.json', 'w', encoding='utf-8') as out:
    out.write(f.read())
