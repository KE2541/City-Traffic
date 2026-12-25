def safe_next_path(next_url: str | None, fallback: str = "/dashboard") -> str:
    """Only allow same-site relative redirect targets."""
    if not next_url:
        return fallback
    if not next_url.startswith("/"):
        return fallback
    if next_url.startswith("//") or next_url.startswith("/\\"):
        return fallback
    return next_url
