"""Expand the existing Jekyll import map in the Netlify deploy copy."""
import os
import json
import re
from pathlib import Path

ROOT=Path(".")
revision=os.environ.get("COMMIT_REF","20261215")[:40]
template=(ROOT/"_includes/modulos-drakon.html").read_text(encoding="utf-8")
paths=[]
for f in ROOT.rglob("*"):
    if f.is_file() and f.suffix in (".mjs",".js") and not any(p in (".git","node_modules") for p in f.parts):
        url="/"+f.as_posix()
        paths.append((url,url+"?v="+revision))
expansion="".join(","+json.dumps(k)+":"+json.dumps(v) for k,v in sorted(paths))
template=re.sub(r"{% for f in site\.static_files %}.*?{% endfor %}",lambda m:expansion,template,flags=re.S)
template=template.replace("{{ site.github.build_revision }}",revision)
raw=re.search(r'<script type="importmap">\s*(.*?)\s*</script>',template,re.S)
json.loads(raw.group(1))
for f in ROOT.glob("*.html"):
    content=f.read_text(encoding="utf-8")
    content=re.sub(r"\A---\r?\n.*?\r?\n---\r?\n","",content,count=1,flags=re.S)
    content=content.replace("{% include modulos-drakon.html %}",template).replace("{{ site.github.build_revision }}",revision)
    f.write_text(content,encoding="utf-8")
print("DRAKON: import map expanded; revision",revision)
