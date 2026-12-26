//! TLS helpers for the node TCP protocol and the HTTP read API.
//!
//! Uses rustls with the ring provider. Server and client verify with a
//! cluster CA certificate (`--tls-ca`): the node certificate must carry the
//! IP address (or DNS name) that the client dials. The deploy script makes
//! one CA and one certificate per node.

use rustls::pki_types::{CertificateDer, PrivateKeyDer, ServerName};
use rustls::{
    ClientConfig, ClientConnection, RootCertStore, ServerConfig, ServerConnection, StreamOwned,
};
use std::fs::File;
use std::io::BufReader;
use std::net::TcpStream;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

fn provider() -> Arc<rustls::crypto::CryptoProvider> {
    #[allow(deprecated)]
    {
        Arc::new(rustls::crypto::ring::default_provider())
    }
}

/// Install the ring crypto provider once per process.
pub fn install_provider() {
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
}

fn load_certs(path: &Path) -> Result<Vec<CertificateDer<'static>>, String> {
    let file = File::open(path).map_err(|error| format!("open certificate {}: {error}", path.display()))?;
    let mut reader = BufReader::new(file);
    let certs: Result<Vec<_>, _> = rustls_pemfile::certs(&mut reader).collect();
    let certs = certs.map_err(|error| format!("read certificate {}: {error}", path.display()))?;
    if certs.is_empty() {
        return Err(format!("no certificate found in {}", path.display()));
    }
    Ok(certs)
}

fn load_key(path: &Path) -> Result<PrivateKeyDer<'static>, String> {
    let file = File::open(path).map_err(|error| format!("open private key {}: {error}", path.display()))?;
    let mut reader = BufReader::new(file);
    rustls_pemfile::private_key(&mut reader)
        .map_err(|error| format!("read private key {}: {error}", path.display()))?
        .ok_or_else(|| format!("no private key found in {}", path.display()))
}

/// Build the server TLS config from a PEM certificate chain and key.
pub fn load_server_config(cert: &Path, key: &Path) -> Result<Arc<ServerConfig>, String> {
    install_provider();
    let certs = load_certs(cert)?;
    let key = load_key(key)?;
    let config = ServerConfig::builder_with_provider(provider())
        .with_safe_default_protocol_versions()
        .map_err(|error| format!("tls server provider: {error}"))?
        .with_no_client_auth()
        .with_single_cert(certs, key)
        .map_err(|error| format!("tls server config: {error}"))?;
    Ok(Arc::new(config))
}

/// Build the client TLS config that trusts one CA certificate.
pub fn load_client_config(ca: &Path) -> Result<Arc<ClientConfig>, String> {
    install_provider();
    let mut roots = RootCertStore::empty();
    for cert in load_certs(ca)? {
        roots
            .add(cert)
            .map_err(|error| format!("add CA {}: {error}", ca.display()))?;
    }
    if roots.is_empty() {
        return Err(format!("CA file {} has no usable certificate", ca.display()));
    }
    let config = ClientConfig::builder_with_provider(provider())
        .with_safe_default_protocol_versions()
        .map_err(|error| format!("tls client provider: {error}"))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(Arc::new(config))
}

/// Wrap an accepted TCP stream in a TLS server session and finish the handshake.
pub fn wrap_server(
    stream: TcpStream,
    config: &Arc<ServerConfig>,
) -> Result<StreamOwned<ServerConnection, TcpStream>, String> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let conn = ServerConnection::new(Arc::clone(config))
        .map_err(|error| format!("tls server session: {error}"))?;
    let mut tls = StreamOwned::new(conn, stream);
    tls.conn
        .complete_io(&mut tls.sock)
        .map_err(|error| format!("tls handshake: {error}"))?;
    Ok(tls)
}

fn host_of(addr: &str) -> &str {
    let host = addr.rsplit_once(':').map(|(host, _)| host).unwrap_or(addr);
    host.trim_start_matches('[').trim_end_matches(']')
}

/// Dial `addr`, verify the server certificate for the host in `addr`, and
/// finish the handshake. `read_timeout_secs` is set on the socket afterwards.
pub fn connect(
    addr: &str,
    config: Arc<ClientConfig>,
    read_timeout_secs: u64,
) -> Result<StreamOwned<ClientConnection, TcpStream>, String> {
    let host = host_of(addr);
    let server_name =
        ServerName::try_from(host.to_string()).map_err(|error| format!("bad server name {host}: {error}"))?;
    let stream = TcpStream::connect(addr).map_err(|error| format!("connect {addr}: {error}"))?;
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let conn = ClientConnection::new(config, server_name)
        .map_err(|error| format!("tls client session: {error}"))?;
    let mut tls = StreamOwned::new(conn, stream);
    tls.conn
        .complete_io(&mut tls.sock)
        .map_err(|error| format!("tls handshake with {addr}: {error}"))?;
    let _ = tls
        .sock
        .set_read_timeout(Some(Duration::from_secs(read_timeout_secs)));
    Ok(tls)
}
