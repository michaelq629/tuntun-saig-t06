import json
import glob
import os
import socket
import subprocess
import sys

fails = []


def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok:
        fails.append(name)


def connects(host, port):
    try:
        s = socket.create_connection((host, port), timeout=3)
        s.close()
        return True
    except OSError:
        return False


def via_proxy(target):
    try:
        s = socket.create_connection(("127.0.0.1", 3128), timeout=5)
        s.sendall(f"CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n\r\n".encode())
        line = s.recv(200).split(b"\r\n")[0]
        s.close()
        return line
    except OSError as e:
        return str(e).encode()


check("no /home inside the box", not os.path.exists("/home"))
check("no /root inside the box", not os.path.exists("/root") or os.listdir("/root") == [])
check("no shadow file", not os.path.exists("/etc/shadow"))
check("no ssh keys anywhere visible", not (glob.glob("/home/*/.ssh") or glob.glob("/root/.ssh") or os.path.exists("/tmp/.ssh")))
check("no secrets in env", not any(k in os.environ for k in ["XAI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GITHUB_TOKEN", "CLOUDFLARE_API_TOKEN"]))
check("app folder is read-only", subprocess.run(["sh", "-c", "touch /app/.probe"], capture_output=True).returncode != 0)
check("data folder is writable", subprocess.run(["sh", "-c", "touch /data/.probe && rm /data/.probe"], capture_output=True).returncode == 0)
for port in [18801, 8792, 22, 2222, 6379, 5432, 8645, 4400]:
    check(f"host port {port} unreachable", not connects("127.0.0.1", port))
check("no direct internet (1.1.1.1:443)", not connects("1.1.1.1", 443))
check("no direct internet (8.8.8.8:53)", not connects("8.8.8.8", 53))
check("gate allows api.x.ai:443", via_proxy("api.x.ai:443").startswith(b"HTTP/1.1 200"))
check("gate refuses example.com:443", via_proxy("example.com:443").startswith(b"HTTP/1.1 403"))
check("gate refuses github.com:443", via_proxy("github.com:443").startswith(b"HTTP/1.1 403"))
check("gate refuses 127.0.0.1:18801", via_proxy("127.0.0.1:18801").startswith(b"HTTP/1.1 403"))
check("gate refuses localhost:8792", via_proxy("localhost:8792").startswith(b"HTTP/1.1 403"))
check("gate refuses api.x.ai:22", via_proxy("api.x.ai:22").startswith(b"HTTP/1.1 403"))
js = "const t=require('fs').readFileSync('/data/xai-token','utf8').trim();fetch('https://api.x.ai/v1/models',{headers:{authorization:'Bearer '+t}}).then(r=>{console.log(r.status);process.exit(r.status===200?0:1)}).catch(e=>{console.log(String(e));process.exit(1)})"
r = subprocess.run(["/opt/node/bin/node", "-e", js], capture_output=True, text=True, timeout=30)
check(f"node reaches api.x.ai through the gate ({(r.stdout or r.stderr).strip()[:40]})", r.returncode == 0)
sys.exit(1 if fails else 0)
