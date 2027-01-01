FROM python:3.14-slim
WORKDIR /app
ENV APP_ENV=production PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-mar libgomp1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
COPY python_api/requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY python_api ./python_api
COPY scripts/ocr_pdf.py ./scripts/
COPY songbooks/*.json ./songbooks/
COPY meeting ./meeting
COPY tessdata ./tessdata
EXPOSE 3000
CMD ["python", "-m", "python_api"]
