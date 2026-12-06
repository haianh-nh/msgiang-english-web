# Audit: Thư viện (P8)

Data (test copy): 13 files (PDF and Word), largest 4.1MB.

## Old problems fixed
1. Storage bucket was public: anyone with a file link could download the school's material without logging in.
   The app now never hands out public links; files open through /api/library/[id]/file, which checks the login and
   redirects to a 5-minute signed link. The bucket on the test database was switched to private.
   **Switch-over: set `official-exercise-library` to private on production too.**
2. Uploads went through a Vercel function, which accepts ~4.5MB per request: larger PDFs/audio failed even though the
   app said 50MB (the largest file stored is 4.1MB). Uploads now go straight to storage with a one-time signed URL
   (POST /api/library/upload-url, PUT the file, POST /api/library with JSON); the server checks the stored object.
3. Downloads streamed the file through the function (same ~4.5MB cap); now a signed-link redirect.
4. Word previews (HTML from the document) are shown in a sandboxed iframe, so nothing in a document can run in the app.

## Notes
- The old multipart upload still works for small files (old screen).
- Teachers/TA can upload and view; Admin/Quản lí/Lễ tân can also delete (second click).
