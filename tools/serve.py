#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ClassFlow 本地演示服务（Python 标准库，跨平台）
功能与 tools/serve.ps1 对齐：
  GET  /api/ping           探测写接口
  POST /api/write          写入仓库内指定目录
  GET  /api/read?path=...  读回已有文件
其余路径按静态文件返回（默认 / -> demo.html）。
用法：python3 tools/serve.py [端口]
"""
import base64
import json
import os
import sys
import threading
import urllib.parse
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def safe_path(rel: str):
    rel = (rel or "").replace("..", "").lstrip("/").replace("/", os.sep)
    full = os.path.abspath(os.path.join(ROOT, rel))
    if not full.startswith(ROOT + os.sep) and full != ROOT:
        return None
    return full


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, text):
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/ping":
            return self._send_json({"ok": True, "write": True, "root": ROOT})
        if parsed.path == "/api/read":
            query = urllib.parse.parse_qs(parsed.query)
            rel = (query.get("path") or [""])[0]
            full = safe_path(rel)
            if not full or not os.path.isfile(full):
                return self._send_text("")
            with open(full, "r", encoding="utf-8", errors="replace") as fh:
                return self._send_text(fh.read())
        if parsed.path in ("/", ""):
            self.path = "/demo.html"
        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/write":
            return self._send_json({"ok": False, "error": "not found"}, 404)
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            folder = str(payload.get("folder") or "")
            files = payload.get("files") or {}
            count, failed = 0, []
            for name, content in files.items():
                rel = (folder + "/" + name) if folder else name
                full = safe_path(rel)
                if not full:
                    failed.append(name)
                    continue
                os.makedirs(os.path.dirname(full), exist_ok=True)
                # {"__b64": "..."} 表示二进制（xlsx 等），否则按 UTF-8 文本写
                if isinstance(content, dict) and "__b64" in content:
                    with open(full, "wb") as fh:
                        fh.write(base64.b64decode(str(content["__b64"])))
                else:
                    with open(full, "w", encoding="utf-8", newline="") as fh:
                        fh.write(str(content))
                count += 1
            return self._send_json({"ok": True, "count": count, "failed": failed, "folder": folder})
        except Exception as exc:  # noqa: BLE001
            return self._send_json({"ok": False, "error": str(exc)}, 400)


def pick_port(candidates):
    import socket
    for port in candidates:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise SystemExit("没有可用端口")


def main():
    args = [a for a in sys.argv[1:] if a.isdigit()]
    candidates = [int(args[0])] if args else [8765, 8766, 8767, 8780, 8899]
    port = pick_port(candidates)
    url = "http://127.0.0.1:%d/demo.html" % port
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("")
    print("  ClassFlow demo server is running")
    print("  Root : %s" % ROOT)
    print("  URL  : %s" % url)
    print("  Write API enabled: records are saved into the repository folder.")
    print("")
    print("  Press Ctrl+C to stop.")
    if os.environ.get("CF_NO_BROWSER") != "1":
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  stopped.")


if __name__ == "__main__":
    main()
