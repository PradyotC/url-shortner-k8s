FROM python:3.11-slim

WORKDIR /app

# Install dependencies first (layer caching — rebuilds faster)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy app code
COPY app.py .

EXPOSE 8080

# Use gunicorn for production — handles concurrent requests properly
CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--workers", "2", "--timeout", "30", "app:app"]
