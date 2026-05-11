from __future__ import annotations

import os



def _normalize_token(s: str) -> str:
    return (s or "").strip().lower()


def _file_stem(path: str) -> str:
    return os.path.splitext(os.path.basename(path))[0].lower()


def _file_basename(path: str) -> str:
    return os.path.basename(path).lower()


def _score_candidate(
    *,
    candidate_path: str,
    keywords_l: list[str],
    extensions_l: set[str],
) -> tuple[int, int, str]:
    """Return sortable score tuple.

    Higher is better, but we will sort ascending with inverse/weights accordingly.
    Tuple is: (primary_rank, path_len, tie_breaker)

    primary_rank: smaller is better.
    """
    base_l = _file_basename(candidate_path)
    stem_l = _file_stem(candidate_path)

    # Primary rank bucket
    # 0: exact basename match on something user provided (including extension)
    # 1: exact stem match on something user provided (filename without ext)
    # 2: keyword appears in basename
    # 3: keyword appears in stem
    # 4: fallback
    filenameish = [k for k in keywords_l if ('.' in k) or (k in extensions_l)]
    if filenameish and any(base_l == tok for tok in filenameish):
        primary = 0
    elif any(stem_l == k for k in keywords_l):
        primary = 1
    elif any(k in base_l for k in keywords_l):
        primary = 2
    elif any(k in stem_l for k in keywords_l):
        primary = 3
    else:
        primary = 4

    return (primary, len(candidate_path), base_l)


def open_document_by_keywords(keywords, search_roots=None, extensions=None):
    """Search for a document in configured roots and open it.


    Matching strategy:
      1) If user provided something that looks like a filename (contains '.' or endswith a known extension),
         try exact basename match first.
      2) Otherwise, do keyword substring match.

    Returns a user-friendly message.


    - keywords: list[str] (case-insensitive)
    - search_roots: list[str] or None -> defaults to [cwd, repo dir]
    - extensions: list[str] or None -> defaults to Word/PDF/common office types

    Returns a user-friendly message.
    """
    if not keywords:
        return "I need keywords to find the document."

    keywords_l = [k.lower().strip() for k in keywords if k]

    if extensions is None:
        extensions = [".doc", ".docx", ".pdf", ".txt", ".md", ".rtf", ".xls", ".xlsx", ".csv", ".ppt", ".pptx"]

    if search_roots is None:
        search_roots = [os.getcwd()]

    # Also check common project-local folders
    for extra in ["docs", "documents", "diaries", "doc", "files"]:
        p = os.path.join(os.getcwd(), extra)
        if os.path.isdir(p) and p not in search_roots:
            search_roots.append(p)

    # Add parent folder (common OneDrive/Documents layout)
    parent = os.path.dirname(os.getcwd())
    if os.path.isdir(parent) and parent not in search_roots:
        search_roots.append(parent)

    # Add typical Windows user folders (best-effort)
    for p in [
        os.path.join(os.path.dirname(parent), "Downloads"),
        os.path.join(os.path.dirname(parent), "Desktop"),
        os.path.join(os.path.dirname(parent), "Documents"),
        os.path.join(parent, "Downloads"),
        os.path.join(parent, "Desktop"),
    ]:
        if os.path.isdir(p) and p not in search_roots:
            search_roots.append(p)

    # De-dupe and normalize extensions to a set for fast lookup
    extensions_l = {(_normalize_token(e) if isinstance(e, str) else str(e)).strip() for e in extensions}
    extensions_l = {e if e.startswith('.') else f".{e}" for e in extensions_l if e}

    # 1) Collect candidate files (no heavy abstraction: single pass over roots)
    #    Use scoring to rank candidates deterministically.
    scored: list[tuple[int, int, str, str]] = []

    for root in search_roots:
        if not root or not os.path.isdir(root):
            continue
        for dirpath, _, filenames in os.walk(root):
            for fn in filenames:
                ext = os.path.splitext(fn)[1].lower()
                if ext not in extensions_l:
                    continue
                full = os.path.join(dirpath, fn)
                if not os.path.isfile(full):
                    continue

                primary, path_len, base_l = _score_candidate(
                    candidate_path=full,
                    keywords_l=keywords_l,
                    extensions_l=extensions_l,
                )
                scored.append((primary, path_len, base_l, full))

    if not scored:
        return f"Couldn't find a matching document for: {', '.join(keywords)}"

    # Sort by: primary rank, then path length, then basename
    scored.sort(key=lambda t: (t[0], t[1], t[2]))
    target = scored[0][3]

    if not target or not os.path.isfile(target):
        return f"Found a candidate for '{', '.join(keywords)}' but it is not a valid file."

    try:
        os.startfile(target)  # Windows
        return f"Opening {os.path.basename(target)} ✅"
    except Exception as e:
        # Fallback: try using webbrowser for file URIs
        try:
            import webbrowser

            webbrowser.open('file://' + target.replace('\\', '/'))
            return f"Opening {os.path.basename(target)} ✅"
        except Exception:
            return (
                f"Found '{os.path.basename(target)}' at a path, but couldn't open it. "
                f"Error: {type(e).__name__}"
            )


