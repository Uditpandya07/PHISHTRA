FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src ./src
COPY releases ./releases

EXPOSE 8080

# --no-proxy-headers: only src/client_ip.py decides which proxies to believe.
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8080", "--no-proxy-headers"]
