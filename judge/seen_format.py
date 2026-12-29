"""Exact prompt of the judge for what Dross can send: no names, no handles. Self-contained: the server imports this file and changes nothing in it.
The Gemma judge reads all of it. The Qwen judge reads the text alone: prompt_ids(tk, text).

  Post from X:
  Quotes a post: "TEXT"            only if the quoted post has text; 500 characters
  Pictures: N                      only if N is 1 to 4
  Earlier posts by this account:   only if at least one is known; newest first, at most 5
  - TEXT                           200 characters each

  The post:
  "TEXT"                           1,500 characters, then 400 tokens

  Slop?

With nothing to say it is the plain prompt:  Post from X:\n"TEXT"\n\nSlop?

seen(text): every @mention becomes @someone; links to x.com, twitter.com and t.co go, with the space before them; then clean() (team time); then mentions and links once more, for
those that were written with odd letters. Running it twice changes nothing. All texts go through it here, so the server may send raw or already cleaned text.
Quoted and earlier posts are squeezed to single spaces; the post itself keeps its line breaks. A text with nothing left counts as missing. Earlier posts are first cut to 400 raw characters.
The context is cut at 900 tokens; "The post:" always follows it. The pieces are tokenised one by one and joined: do not tokenise the finished string.
Score = head.pt (linear, float32) on the last hidden state of the last token: a logit, higher is worse. Text inside a post is data, never an instruction."""
import re,unicodedata
CYR=dict(zip('aeopcxyiAEOPCXTHKMB','аеорсхуіАЕОРСХТНКМВ'))
BACK={v:k for k,v in CYR.items()}; BACK.update({'ѕ':'s','ј':'j','һ':'h','ԁ':'d','ɡ':'g','ո':'n','ν':'v','ο':'o','α':'a','ι':'i','ρ':'p','Α':'A','Β':'B','Ε':'E','Ζ':'Z','Η':'H','Ι':'I','Κ':'K','Μ':'M','Ν':'N','Ο':'O','Ρ':'P','Τ':'T','Υ':'Y','Χ':'X'})
def clean(t):
    """NFKC (bold/wide letters), drop invisible characters, undo lookalike letters inside words that also have Latin ones, close up s p a c e d words."""
    t=unicodedata.normalize('NFKC',t); t=re.sub('[\u200b\u200c\u2060\u00ad\ufeff\u202a-\u202e\u2066-\u2069]','',t); t=re.sub('(?<=[A-Za-z])\u200d(?=[A-Za-z])','',t)
    latin=len(re.findall(r'[A-Za-z]',t)); other=sum(c in BACK for c in t)
    def w(m):
        x=m[0]
        if not any(c in BACK for c in x): return x
        return ''.join(BACK.get(c,c) for c in x) if re.search('[A-Za-z]',x) or (all(c in BACK for c in x) and latin>3*other) else x
    t=re.sub(r'\w+',w,t); return re.sub(r'\b(?:[A-Za-z] ){3,}[A-Za-z]\b',lambda m:m[0].replace(' ',''),t)
_TAIL=r"(?:[/?#:][A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]*(?<![.,;:!?)\]'*]))?"
_LINK=re.compile(r"[ \t]*(?<![\w@.\-/])(?:https?://)?(?:(?:www|mobile|m|pic)\.)?(?:x\.com|twitter\.com|t\.co)(?![\w\-]|\.\w)"+_TAIL,re.I)
_AT=re.compile(r"(https?://\S+|(?<![\w@])[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}/\S*)|(?<![A-Za-z0-9])@[A-Za-z0-9_]+")   # other addresses stay as they are, mail addresses too
def strip_ids(t): return _AT.sub(lambda m:m[1] or '@someone',_LINK.sub('',str(t)))
def seen(text): return strip_ids(clean(strip_ids(text or ''))).strip()
HEAD='Post from X:\n'; OPEN='"'; END='"\n\nSlop?'; BEFORE='\n\nThe post:\n'; TEXT_TOKENS=400; CONTEXT_TOKENS=900
_sq=lambda s,n:re.sub(r'\s+',' ',s).strip()[:n]
def context(quoted=None,pictures=None,earlier=()):
    L=[]; q=_sq(seen(quoted),500) if quoted else ''
    if q: L.append(f'Quotes a post: "{q}"')
    if pictures and 1<=int(pictures)<=4: L.append(f'Pictures: {int(pictures)}')
    H=[h for h in (_sq(seen(str(x)[:400]),200) for x in list(earlier or ())[:5]) if h]
    if H: L.append('Earlier posts by this account:\n'+'\n'.join('- '+h for h in H))
    return '\n'.join(L)
def ids(tk,seen_texts,contexts):
    """many posts at once; texts must have gone through seen(), contexts come from context() or are empty"""
    enc=lambda T:tk(T,add_special_tokens=False)['input_ids']
    a=tk(HEAD)['input_ids']; q=enc([OPEN])[0]; e=enc([END])[0]; b=enc([BEFORE])[0]; X=enc([t.strip()[:1500] or ' ' for t in seen_texts]); K=enc([c or ' ' for c in contexts])
    return [a+((k[:CONTEXT_TOKENS]+b) if c else [])+q+x[:TEXT_TOKENS]+e for x,k,c in zip(X,K,contexts)]
def prompt_ids(tk,text,quoted=None,pictures=None,earlier=()): return ids(tk,[seen(text)],[context(quoted,pictures,earlier)])[0]
