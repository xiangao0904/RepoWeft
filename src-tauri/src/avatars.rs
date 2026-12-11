use serde::Deserialize;
use serde_json::Value;
use std::sync::OnceLock;

fn commit_author(html: &str) -> Option<String> {
    let start = html.find("\"authors\":[")? + "\"authors\":".len();
    let mut decoder = serde_json::Deserializer::from_str(&html[start..]);
    let authors = Vec::<Value>::deserialize(&mut decoder).ok()?;
    let raw = authors.first()?.get("avatarUrl")?.as_str()?;
    let url = reqwest::Url::parse(raw).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("avatars.githubusercontent.com") {
        return None;
    }
    Some(raw.to_string())
}

#[tauri::command]
pub async fn github_commit_avatar(
    repository: String,
    hash: String,
) -> Result<Option<String>, String> {
    if repository.split('/').count() != 2
        || repository.split('/').any(|part| {
            part.is_empty()
                || part == "."
                || part == ".."
                || !part
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
        })
        || hash.len() != 40
        || !hash.chars().all(|c| c.is_ascii_hexdigit())
    {
        return Err("Invalid GitHub commit".into());
    }
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("RepoWeft/", env!("CARGO_PKG_VERSION")))
            .timeout(std::time::Duration::from_secs(8))
            .build()
            .expect("HTTP client")
    });
    let mut response = client
        .get(format!("https://github.com/{repository}/commit/{hash}"))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    if response.content_length().unwrap_or(0) > 4 * 1024 * 1024 {
        return Ok(None);
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > 4 * 1024 * 1024 {
            return Ok(None);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(commit_author(&String::from_utf8_lossy(&bytes)))
}

fn image_url(identity: &str) -> Option<String> {
    match identity.split_once('/') {
        Some(("u", id))
            if !id.is_empty() && id.len() <= 20 && id.bytes().all(|b| b.is_ascii_digit()) =>
        {
            Some(format!(
                "https://avatars.githubusercontent.com/u/{id}?s=80&v=4"
            ))
        }
        Some(("login", login))
            if !login.is_empty()
                && login.len() <= 39
                && login
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
                && !login.starts_with('-')
                && !login.ends_with('-') =>
        {
            Some(format!("https://github.com/{login}.png?s=80"))
        }
        _ => None,
    }
}

fn image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some("image/jpeg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("image/webp")
    } else {
        None
    }
}
#[derive(serde::Serialize)]
pub struct AvatarImage {
    mime: String,
    bytes: Vec<u8>,
}

// Download public avatars outside the webview so CORS and per-element image
// failures cannot split the account menu and commit history into separate caches.
#[tauri::command]
pub async fn github_avatar_image(identity: String) -> Result<AvatarImage, String> {
    let url = image_url(&identity).ok_or("Invalid GitHub avatar")?;
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("RepoWeft/", env!("CARGO_PKG_VERSION")))
            .timeout(std::time::Duration::from_secs(8))
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 5 {
                    return attempt.error("Too many avatar redirects");
                }
                if attempt.url().scheme() == "https"
                    && matches!(
                        attempt.url().host_str(),
                        Some("github.com" | "avatars.githubusercontent.com")
                    )
                {
                    attempt.follow()
                } else {
                    attempt.error("Invalid avatar redirect")
                }
            }))
            .build()
            .expect("HTTP client")
    });
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    const MAX_BYTES: usize = 72_000;
    if response.content_length().unwrap_or(0) > MAX_BYTES as u64 {
        return Err("Avatar too large".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err("Avatar too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let mime = image_mime(&bytes)
        .ok_or("Invalid avatar image")?
        .to_string();
    Ok(AvatarImage { mime, bytes })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn image_requests_only_accept_public_github_identities() {
        assert_eq!(
            image_url("u/123").unwrap(),
            "https://avatars.githubusercontent.com/u/123?s=80&v=4"
        );
        assert_eq!(
            image_url("login/alice").unwrap(),
            "https://github.com/alice.png?s=80"
        );
        for identity in [
            "u/",
            "u/../private",
            "u/1?x=1",
            "login/a/b",
            "login/-alice",
            "https://evil.test/x",
        ] {
            assert!(image_url(identity).is_none());
        }
        assert_eq!(image_mime(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(image_mime(b"\xff\xd8\xffrest"), Some("image/jpeg"));
        assert_eq!(image_mime(b"GIF89arest"), Some("image/gif"));
        assert_eq!(image_mime(b"RIFF1234WEBPrest"), Some("image/webp"));
        assert!(image_mime(b"<html>error</html>").is_none());
        assert!(image_mime(b"<svg></svg>").is_none());
    }
    #[test]
    #[ignore = "Set REPOWEFT_GITHUB_REPOSITORY and REPOWEFT_GITHUB_HASH for a live check"]
    fn live_github_avatar() {
        let repo = std::env::var("REPOWEFT_GITHUB_REPOSITORY").unwrap();
        let hash = std::env::var("REPOWEFT_GITHUB_HASH").unwrap();
        let avatar = tauri::async_runtime::block_on(github_commit_avatar(repo, hash)).unwrap();
        assert!(
            avatar
                .unwrap()
                .starts_with("https://avatars.githubusercontent.com/")
        );
    }
    #[test]
    fn resolves_verified_author_without_rest_api_and_rejects_other_hosts() {
        let html = r#"<script>{"authors":[{"login":"alice","avatarUrl":"https://avatars.githubusercontent.com/u/1?v=4"}],"other":1}</script>"#;
        assert_eq!(
            commit_author(html).as_deref(),
            Some("https://avatars.githubusercontent.com/u/1?v=4")
        );
        assert!(
            commit_author(&html.replace("avatars.githubusercontent.com", "evil.test")).is_none()
        );
        assert!(commit_author("no metadata").is_none());
    }
}
