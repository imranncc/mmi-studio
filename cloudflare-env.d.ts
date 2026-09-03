declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    BUCKET: R2Bucket;
    MMI_HOST_SECRET_SHA256?: string;
  }
}
