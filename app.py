import os
import random
import string
import redis
from flask import Flask, request, jsonify, redirect, abort

app = Flask(__name__)

# Redis connection — uses the K8s Service DNS name "redis-service"
r = redis.Redis(
    host=os.getenv("REDIS_HOST", "redis-service"),
    port=int(os.getenv("REDIS_PORT", 6379)),
    decode_responses=True
)

def generate_code(length=6):
    chars = string.ascii_letters + string.digits
    return "".join(random.choices(chars, k=length))


@app.route("/health")
def health():
    """Liveness probe endpoint — K8s calls this every 10s."""
    try:
        r.ping()
        return jsonify({"status": "ok", "redis": "connected"}), 200
    except Exception as e:
        return jsonify({"status": "error", "detail": str(e)}), 500


@app.route("/shorten", methods=["POST"])
def shorten():
    """POST {"url": "https://..."} → returns {"short_code": "abc123", "short_url": "..."}"""
    data = request.get_json()
    if not data or "url" not in data:
        return jsonify({"error": "provide a 'url' field"}), 400

    original_url = data["url"]
    code = generate_code()

    # Retry on collision (extremely rare)
    while r.exists(code):
        code = generate_code()

    r.set(code, original_url)
    host = request.host_url.rstrip("/")
    return jsonify({"short_code": code, "short_url": f"{host}/{code}"}), 201


@app.route("/<code>")
def redirect_to_url(code):
    """GET /<code> → 302 redirect to original URL."""
    original_url = r.get(code)
    if not original_url:
        abort(404)
    return redirect(original_url, code=302)


@app.route("/stats")
def stats():
    """Returns total number of shortened URLs stored."""
    total = r.dbsize()
    return jsonify({"total_urls": total})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080)
