from pathlib import Path

from fastapi.templating import Jinja2Templates

from app.config import settings

APP_DIR = Path(__file__).resolve().parent

templates = Jinja2Templates(directory=str(APP_DIR / "templates"))
templates.env.globals.update(app_name=settings.app_name)
