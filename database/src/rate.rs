//! In-memory rate limiter: a fixed window per client IP.
//!
//! Loopback peers (the CLI and the local scripts on a board) are never
//! limited. Every other IP gets `limit` requests per `window`; further
//! requests get a "Limited" decision until the window rolls over. The first
//! rejection in a window is marked so the caller can write one audit line
//! instead of one line per rejected request.

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const RATE_WINDOW: Duration = Duration::from_secs(10);
pub const HTTP_RATE_LIMIT: u32 = 120;
pub const TCP_RATE_LIMIT: u32 = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Allowed,
    Limited { first: bool },
}

struct Bucket {
    window_start: Instant,
    count: u32,
    limited_logged: bool,
}

pub struct RateLimiter {
    limit: u32,
    window: Duration,
    buckets: Mutex<HashMap<IpAddr, Bucket>>,
}

impl RateLimiter {
    pub fn new(limit: u32, window: Duration) -> Self {
        Self {
            limit: limit.max(1),
            window,
            buckets: Mutex::new(HashMap::new()),
        }
    }

    pub fn limit(&self) -> u32 {
        self.limit
    }

    pub fn allow(&self, ip: IpAddr) -> Decision {
        if ip.is_loopback() {
            return Decision::Allowed;
        }
        let now = Instant::now();
        let mut buckets = match self.buckets.lock() {
            Ok(buckets) => buckets,
            Err(_) => return Decision::Allowed,
        };
        // Keep the map bounded: drop old windows when many addresses are seen.
        if buckets.len() > 4096 {
            let window = self.window;
            buckets.retain(|_, bucket| now.duration_since(bucket.window_start) < window);
        }
        let bucket = buckets.entry(ip).or_insert(Bucket {
            window_start: now,
            count: 0,
            limited_logged: false,
        });
        if now.duration_since(bucket.window_start) >= self.window {
            *bucket = Bucket {
                window_start: now,
                count: 0,
                limited_logged: false,
            };
        }
        if bucket.count < self.limit {
            bucket.count += 1;
            Decision::Allowed
        } else if !bucket.limited_logged {
            bucket.limited_logged = true;
            Decision::Limited { first: true }
        } else {
            Decision::Limited { first: false }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn rate_limiter_windows_and_loopback() {
        let limiter = RateLimiter::new(2, Duration::from_millis(80));
        let remote = IpAddr::V4(Ipv4Addr::new(100, 64, 0, 9));
        let loopback = IpAddr::V4(Ipv4Addr::LOCALHOST);
        assert_eq!(limiter.allow(loopback), Decision::Allowed);
        for _ in 0..100 {
            assert_eq!(limiter.allow(loopback), Decision::Allowed);
        }
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Limited { first: true });
        assert_eq!(limiter.allow(remote), Decision::Limited { first: false });
        // A different address has its own bucket.
        let other = IpAddr::V4(Ipv4Addr::new(100, 64, 0, 10));
        assert_eq!(limiter.allow(other), Decision::Allowed);
        std::thread::sleep(Duration::from_millis(110));
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Limited { first: true });
    }
}
