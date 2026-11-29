# 공유 드라이브 큰 저장소 (Cloudflare R2) 연결하기

지금 드라이브는 서버 무료 공간(모두 1GB, 한 파일 50MB)만 써요. Cloudflare R2를 연결하면 **한 파일 2GB, 모두 9GB**까지 올릴 수 있어요.
R2는 10GB까지 무료이고, 넘지 않게 앱과 서버가 9GB에서 올리기를 막아요. 연결하지 않아도 드라이브는 지금처럼 그대로 돌아가요.

열쇠(비밀 값)는 관리자가 직접 넣어요. 채팅, 저장소, 앱 화면 어디에도 적지 않아요.

## 관리자가 할 일 (한 번만, 10분쯤)

1. **Cloudflare 가입 · R2 켜기**
   - dash.cloudflare.com 에서 가입하고 왼쪽 메뉴의 Storage & databases › R2 로 가요.
   - R2를 켜는 과정에서 결제 수단을 물어볼 수 있어요. 10GB, 올리기 100만 번, 받기 1,000만 번까지는 요금이 없어요.
2. **버킷 만들기**
   - Create bucket, 이름은 `somer-drive` (다른 이름도 됨), 나머지는 기본값.
   - 만든 버킷 › Settings › CORS Policy › Add CORS policy › JSON 칸에 아래를 그대로 붙여 넣고 Save.

   ```json
   [
     {
       "AllowedOrigins": ["https://hchishj-alt.github.io"],
       "AllowedMethods": ["GET", "PUT", "HEAD", "DELETE"],
       "AllowedHeaders": ["content-type", "content-disposition"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. **API 토큰 만들기**
   - R2 화면의 Account Details › API Tokens 옆 Manage › Create Account API token (또는 Create User API token).
   - Permissions 는 **Object Read & Write**, 적용할 버킷은 방금 만든 것 하나만.
   - 만들면 **Access Key ID** 와 **Secret Access Key** 가 한 번만 보여요. 창을 닫기 전에 다음 단계로 바로 옮겨 넣어요.
   - 같은 화면의 S3 주소 `https://<계정 ID>.r2.cloudflarestorage.com` 에서 계정 ID를 봐 둬요.
4. **Supabase에 열쇠 넣기**
   - Supabase 대시보드 › Edge Functions › Secrets 에 네 가지를 넣고 Save.

   | Key | Value |
   |---|---|
   | `R2_ACCOUNT_ID` | 계정 ID |
   | `R2_ACCESS_KEY_ID` | Access Key ID |
   | `R2_SECRET_ACCESS_KEY` | Secret Access Key |
   | `R2_BUCKET` | 버킷 이름 (`somer-drive`) |
5. **확인**
   - 앱의 공유 드라이브 › "큰 파일도 올리려면" › "연결됐는지 확인". 연결되면 큰 저장소 사용량 줄이 생겨요.
   - 파일 하나를 올리고, 열어 보고, 바깥 링크를 만들어 다른 브라우저에서 받아 봐요.

## 서버 쪽 준비 (코드 담당이 한 번)

- `supabase/setup.sql` 21번을 SQL Editor에서 실행.
- Edge Functions › Deploy a new function › Via Editor 에 `supabase/functions/drive-r2/index.ts` 를 붙여 넣고 이름을 `drive-r2` 로 배포.
- 배포한 뒤 함수 Settings에서 **Verify JWT with legacy secret 을 끔**. 앱이 새 공개 키(sb_publishable_…)를 쓰고 바깥 공유 링크는 로그인 없이 열려야 해서예요. 누가 되는지는 함수가 부른 사람의 로그인 표를 DB에 넘겨 DB 규칙으로 확인해요.
- 열쇠가 없는 동안 이 함수는 "꺼짐"이라고만 답해요.
- 2026-11-29: 21번 실행, 함수 배포, 위 설정까지 끝냄. 함수가 "꺼짐"으로 답하는 것 확인.

## 어떻게 돌아가나요

- 파일 알맹이는 브라우저와 R2가 직접 주고받아요. 서버 함수는 "이 사람이 이 파일을 올려도/받아도/지워도 되는지"를 DB에 물어본 뒤 잠깐짜리 주소에 서명만 해요.
- 누가 되는지는 DB가 정해요: 살아 있는 정식 멤버만, 프로젝트 멤버끼리만 보는 파일은 그 멤버와 관리자만, 지우기는 올린 사람과 관리자만.
- 바깥 공유 링크는 `…/s.html#번호.열쇠` 꼴이에요. 열 때마다 서버가 링크 기록을 확인하고 10분짜리 주소를 내줘서, 30일짜리도 되고 링크를 하나씩 끊을 수도 있어요.
- 전에 서버 저장소에 올린 파일은 그대로 거기에 있고 그대로 열려요. 연결한 뒤 새로 올리는 파일만 큰 저장소로 가요.

## 끄고 싶을 때

Supabase Secrets에서 `R2_` 값을 지우면 새 파일은 다시 서버 저장소로 가요. 큰 저장소에 있던 파일은 다시 연결할 때까지 열리지 않아요.
