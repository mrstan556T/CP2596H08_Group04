"""Read-only business checks against the local GlassFish deployment."""
import http.cookiejar
import json
import os
import urllib.error
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = urllib.request.build_opener(
    urllib.request.ProxyHandler({}), NoRedirect(),
    urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(operation, expected=200, **data):
    request = urllib.request.Request(
        "http://127.0.0.1:18380/concordia/api/v1",
        json.dumps(dict(operation=operation, data=data)).encode(),
        {"Content-Type": "application/json", "X-Concordia": "1"})
    try:
        with client.open(request, timeout=75) as response:
            status, body = response.status, json.load(response)
    except urllib.error.HTTPError as error:
        status, body = error.code, {}
    if status != expected:
        raise SystemExit(f"FAIL {operation} HTTP {status}, expected {expected}")
    print(f"PASS {operation} HTTP {status}")
    return body


def main():
    with open(os.environ["CONCORDIA_QA_MEMBER_FILE"], encoding="utf-8-sig") as stream:
        user = json.load(stream)
    call("wallet.summary", 401)
    call("auth.login", email=user["email"], currentPassword=user["password"])
    try:
        wallet = call("wallet.summary")
        for field in ("availableCents", "escrowCents", "pendingCents"):
            if not isinstance(wallet.get(field), int):
                raise SystemExit(f"FAIL wallet field {field}")
        call("records.list", 403, view="audit")
        call("records.list", 403, view="report", reportName="Sales and platform fees")
        call("policies.get", 403)
        call("assistant.ask", 403, question="Transfer 3 USD")
        call("assistant.ask", 403, question="Show policy history")
        if not call("assistant.ask", question="What is my wallet balance?").get("answer"):
            raise SystemExit("FAIL missing Gemini answer")
    finally:
        call("auth.logout")
    call("wallet.summary", 401)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit("FAIL " + type(error).__name__) from None
