#!/bin/bash
set -u
O='http://localhost:4173'
CID='00000000-0000-0000-0000-000000000000'
RED='http://localhost:4173/'
VER=$(head -c 48 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n' | head -c 64)
CHAL=$(printf %s "$VER" | openssl dgst -sha256 -binary | base64 | tr '+/' '-_' | tr -d '=\n')
echo "code_verifier used: $VER" > 00-inputs.txt
echo "code_challenge (S256): $CHAL" >> 00-inputs.txt
echo "client_id: $CID; code: fake-code; refresh_token: fake-refresh-token; bearer: not-a-token" >> 00-inputs.txt
date -u +"measured at %Y-%m-%dT%H:%M:%SZ" >> 00-inputs.txt
pre() { # name url method headers
  curl -sS -i -X OPTIONS "$2" -H "Origin: $O" -H "Access-Control-Request-Method: $3" ${4:+-H "Access-Control-Request-Headers: $4"} > "$1-preflight.txt" 2>&1; }
for T in consumers common; do
  U="https://login.microsoftonline.com/$T/oauth2/v2.0/token"
  pre token-$T "$U" POST content-type
  curl -sS -i "$U" -H "Origin: $O" --data-urlencode "client_id=$CID" --data-urlencode grant_type=authorization_code --data-urlencode code=fake-code --data-urlencode "redirect_uri=$RED" --data-urlencode "code_verifier=$VER" --data-urlencode "scope=Files.ReadWrite.AppFolder offline_access" > token-$T-authcode-request.txt 2>&1
  curl -sS -i "$U" -H "Origin: $O" --data-urlencode "client_id=$CID" --data-urlencode grant_type=refresh_token --data-urlencode refresh_token=fake-refresh-token --data-urlencode "scope=Files.ReadWrite.AppFolder offline_access" > token-$T-refresh-request.txt 2>&1
  curl -sS -i -G "https://login.microsoftonline.com/$T/oauth2/v2.0/authorize" --data-urlencode "client_id=$CID" --data-urlencode response_type=code --data-urlencode "redirect_uri=$RED" --data-urlencode "scope=Files.ReadWrite.AppFolder offline_access" --data-urlencode "code_challenge=$CHAL" --data-urlencode code_challenge_method=S256 --data-urlencode state=fake-state -o authorize-$T-body.html -D authorize-$T-headers.txt 2>&1
done
G=https://graph.microsoft.com/v1.0/me/drive/special
B='Authorization: Bearer not-a-token'
pre graph-approot "$G/approot" GET authorization
curl -sS -i "$G/approot" -H "Origin: $O" -H "$B" > graph-approot-request.txt 2>&1
pre graph-children "$G/approot/children" GET authorization
curl -sS -i "$G/approot/children" -H "Origin: $O" -H "$B" > graph-children-request.txt 2>&1
pre graph-put "$G/approot:/Thaw.pwk:/content" PUT authorization,content-type,if-match
curl -sS -i -X PUT "$G/approot:/Thaw.pwk:/content" -H "Origin: $O" -H "$B" -H 'Content-Type: application/octet-stream' -H 'If-Match: "{00000000-0000-0000-0000-000000000000},1"' --data-binary '{"fake":true}' > graph-put-request.txt 2>&1
pre graph-get-content "$G/approot:/Thaw.pwk:/content" GET authorization
curl -sS -i "$G/approot:/Thaw.pwk:/content" -H "Origin: $O" -H "$B" > graph-get-content-request.txt 2>&1
pre graph-upload-session "$G/approot:/big.pwk:/createUploadSession" POST authorization,content-type
curl -sS -i -X POST "$G/approot:/big.pwk:/createUploadSession" -H "Origin: $O" -H "$B" -H 'Content-Type: application/json' --data '{"item":{"@microsoft.graph.conflictBehavior":"replace"}}' > graph-upload-session-request.txt 2>&1
