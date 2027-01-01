import os

import uvicorn

from .app import app

if __name__ == "__main__":
    uvicorn.run(app, host=os.getenv("HOST", "0.0.0.0"), port=int(os.getenv("PORT", "3000")),
                ws_max_size=65536, ws_ping_interval=30, ws_ping_timeout=30, access_log=False)
