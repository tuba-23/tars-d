import json
import re


def extract_json_object(text: str):
    """Extract the first JSON object from text (best-effort)."""
    if not text:
        return None
    # Try direct
    text_s = text.strip()
    if text_s.startswith('{') and text_s.endswith('}'):
        try:
            return json.loads(text_s)
        except Exception:
            pass

    # Find first {...}
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        return None
    candidate = m.group(0)
    try:
        return json.loads(candidate)
    except Exception:
        return None


def action_parser(query: str, llm_output: str):
    """Returns dict with keys: type + payload (best-effort)."""
    obj = extract_json_object(llm_output)
    if not obj:
        return None

    # Accept a couple of shapes
    if "action" in obj and isinstance(obj["action"], str):
        act = obj["action"].strip().lower()
        payload = obj.get("payload", obj.get("args", {}))
        return {"type": act, "payload": payload}

    # Or {type: ..., payload: ...}
    if "type" in obj:
        act = str(obj.get("type")).strip().lower()
        return {"type": act, "payload": obj.get("payload", obj.get("args", {}))}

    return None

