import ipaddress
import os
import re
import socket
import sys
import threading
import time

SOCK, LOG = sys.argv[1], sys.argv[2]
ALLOW = re.compile(r"^api\.x\.ai$")
CONNECT = re.compile(rb"CONNECT ([A-Za-z0-9.-]{1,253}):(\d{1,5}) HTTP/1\.[01]\r\n")


def note(text):
    with open(LOG, "a") as f:
        f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")


def public_ip(host):
    ips = [i[4][0] for i in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
    if not ips or not all(ipaddress.ip_address(ip).is_global for ip in ips):
        return None
    return ips[0]


def pipe(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d:
                break
            b.sendall(d)
    except OSError:
        pass
    for s in (a, b):
        try:
            s.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def client(c):
    up = None
    try:
        c.settimeout(20)
        buf = b""
        while b"\r\n\r\n" not in buf and len(buf) < 8192:
            d = c.recv(4096)
            if not d:
                return
            buf += d
        m = CONNECT.match(buf)
        host = m.group(1).decode().lower() if m else ""
        if not m or m.group(2) != b"443" or not ALLOW.match(host):
            note(f"refused {buf[:80]!r}")
            c.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
            return
        ip = public_ip(host)
        if not ip:
            note(f"refused {host}: not a public address")
            c.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
            return
        up = socket.create_connection((ip, 443), timeout=20)
        c.settimeout(None)
        up.settimeout(None)
        c.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
        t = threading.Thread(target=pipe, args=(up, c), daemon=True)
        t.start()
        pipe(c, up)
        t.join()
    except OSError as e:
        note(f"error {str(e)[:100]}")
    finally:
        for s in (c, up):
            if s:
                s.close()


if os.path.exists(SOCK):
    os.unlink(SOCK)
srv = socket.socket(socket.AF_UNIX)
srv.bind(SOCK)
os.chmod(SOCK, 0o600)
srv.listen(128)
while True:
    conn, _ = srv.accept()
    threading.Thread(target=client, args=(conn,), daemon=True).start()
