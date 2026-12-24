"""Serve the built citizen portal, command center, and API on localhost."""

import argparse
import sys
from pathlib import Path

import uvicorn
from fastapi import HTTPException
from fastapi.responses import FileResponse
from starlette.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "frontend" / "dist"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    if not (BUILD / "index.html").is_file():
        raise SystemExit("Build the frontend with npm run build in frontend/ first.")

    sys.path.insert(0, str(ROOT / "backend"))
    from app.main import app

    if (BUILD / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=BUILD / "assets"), name="frontend-assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "API route not found")

        file = (BUILD / path).resolve()
        if file.is_relative_to(BUILD) and file.is_file():
            return FileResponse(file, headers={"Cache-Control": "no-cache"})
        if Path(path).suffix:
            raise HTTPException(404, "File not found")
        return FileResponse(BUILD / "index.html", headers={"Cache-Control": "no-cache"})

    uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
