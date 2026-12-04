# API. Контекст сборки — корень репозитория: там лежит xlsx, .venv в образ не входит.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend/app /app/app

# Маска *.xlsx не зависит от NFC/NFD имени на macOS. В контейнере путь фиксированный.
COPY *.xlsx /tmp/catalog-src/
RUN python - <<'PY'
import pathlib
import shutil

src = next(pathlib.Path("/tmp/catalog-src").glob("*.xlsx"))
dest = pathlib.Path("/data") / "Базы данных_БИОСБОРКА.xlsx"
dest.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(src, dest)
print(dest, dest.stat().st_size)
PY
RUN rm -rf /tmp/catalog-src

ENV DRUGLIGHT_CATALOG_PATH="/data/Базы данных_БИОСБОРКА.xlsx"

RUN python -c "from app.catalog import load_catalog; c = load_catalog(); print(len(c.rows), c.path)"

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
