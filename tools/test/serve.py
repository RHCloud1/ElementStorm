"""测试服务器用的静态文件服务（替代 python -m http.server）：所有响应加 Cache-Control: no-cache，
浏览器每次都会向服务器确认文件有没有变（没变返回 304，很快），不会拿旧的缓存 JS 模块和新文件混用导致白屏 / 卡加载。
用法：python3 serve.py <端口> <目录>"""
import functools
import http.server
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    root = sys.argv[2] if len(sys.argv) > 2 else '.'
    handler = functools.partial(NoCacheHandler, directory=root)
    http.server.ThreadingHTTPServer(('0.0.0.0', port), handler).serve_forever()
