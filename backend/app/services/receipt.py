import io
import re
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import uuid4
from PIL import Image, UnidentifiedImageError
from fastapi import HTTPException, UploadFile
from app.core.config import settings

ALLOWED={"image/jpeg":".jpg","image/png":".png","image/webp":".webp"}

async def store_and_extract(upload:UploadFile,user_id:str):
    if upload.content_type not in ALLOWED:
        raise HTTPException(415,"Upload a JPEG, PNG or WebP receipt image.")
    data=await upload.read(settings.max_upload_mb*1024*1024+1)
    if not data or len(data)>settings.max_upload_mb*1024*1024:
        raise HTTPException(413,f"Receipt must be smaller than {settings.max_upload_mb} MB.")
    try:
        image=Image.open(io.BytesIO(data))
        if image.width*image.height>25_000_000:
            raise HTTPException(413,"Image dimensions are too large.")
        image.verify()
    except (UnidentifiedImageError,OSError):
        raise HTTPException(415,"The uploaded file is not a valid image.")
    folder=settings.upload_dir/user_id
    folder.mkdir(parents=True,exist_ok=True)
    key=f"{uuid4().hex}{ALLOWED[upload.content_type]}"
    path=folder/key
    path.write_bytes(data)
    text=""; status="manual_review"
    try:
        import pytesseract
        with Image.open(io.BytesIO(data)) as img:
            text=pytesseract.image_to_string(img)[:12000]
        status="processed" if text.strip() else "no_text"
    except Exception:
        status="ocr_unavailable"
    matches=re.findall(r"(?:NGN|N|₦)?\s*([0-9][0-9,]*\.\d{2})",text)
    amount=None
    if matches:
        try: amount=Decimal(matches[-1].replace(",",""))
        except Exception: amount=None
    lines=[line.strip() for line in text.splitlines() if line.strip()]
    merchant=lines[0][:160] if lines else None
    date_match=re.search(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b",text)
    parsed_date=None
    if date_match:
        try: parsed_date=date(int(date_match.group(1)),int(date_match.group(2)),int(date_match.group(3)))
        except ValueError: parsed_date=None
    category="Food & groceries" if re.search(r"market|supermarket|grocery|restaurant|cafe",text,re.I) else "Other"
    return {"storage_key":str(path),"filename":(upload.filename or "receipt")[:255],"mime_type":upload.content_type,"merchant":merchant,"amount":amount,"receipt_date":parsed_date,"ocr_status":status,"category_suggestion":category}
