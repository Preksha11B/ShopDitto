import re

with open('src/backend/seed.ts', 'r', encoding='utf-8') as f:
    content = f.read()

# find PRODUCTS array
products_matches = re.findall(r'name:\s*["\']([^"\']+)["\']', content)
print(f"Products in src/backend/seed.ts: {len(products_matches)}")

with open('prisma/seed.js', 'r', encoding='utf-8') as f:
    p_content = f.read()

prisma_matches = re.findall(r'name:\s*["\']([^"\']+)["\']', p_content)
print(f"Products in prisma/seed.js: {len(prisma_matches)}")
