use std::net::SocketAddr;

use axum::{extract::Query, http::StatusCode, response::IntoResponse, routing::get, Router};
use image::{ImageBuffer, Rgba};
use serde::Deserialize;
use serde_with::serde_as;
use tracing::{error, info};

#[serde_as]
#[derive(Debug, Deserialize)]
struct TileParams {
    #[serde(default = "default_center_x")]
    x: f64,
    #[serde(default = "default_center_y")]
    y: f64,
    #[serde(default = "default_zoom")]
    zoom: f64,
    #[serde(default = "default_size")]
    size: u32,
    #[serde(default = "default_iterations")]
    iterations: u32,
    #[serde(default = "default_palette")]
    palette: String,
}

fn default_center_x() -> f64 { -0.75 }
fn default_center_y() -> f64 { 0.0 }
fn default_zoom() -> f64 { 1.0 }
fn default_size() -> u32 { 512 }
fn default_iterations() -> u32 { 2_000 }
fn default_palette() -> String { "rainbow".to_string() }

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/tile", get(tile));

    let addr: SocketAddr = "0.0.0.0:8081".parse().unwrap();
    info!(%addr, "Starting backend server");
    if let Err(err) = axum::Server::bind(&addr).serve(app.into_make_service()).await {
        error!(%err, "Server exited with error");
    }
}

async fn health() -> &'static str {
    "ok"
}

async fn tile(Query(params): Query<TileParams>) -> impl IntoResponse {
    let size = params.size.clamp(64, 1024);
    let max_iter = params.iterations.clamp(32, 10_000);

    let mut buffer = ImageBuffer::<Rgba<u8>, Vec<u8>>::new(size, size);
    let span = 3.5 / params.zoom.max(1.0);
    let aspect = 1.0;
    let start_x = params.x - span / 2.0;
    let start_y = params.y - span * aspect / 2.0;

    for (x, y, pixel) in buffer.enumerate_pixels_mut() {
        let cx = start_x + (x as f64 / size as f64) * span;
        let cy = start_y + (y as f64 / size as f64) * span;
        let iter = iterate_point(cx, cy, max_iter);
        let color = palette(params.palette.as_str(), iter, max_iter);
        *pixel = Rgba([color[0], color[1], color[2], 255]);
    }

    let mut bytes: Vec<u8> = Vec::with_capacity((size * size * 4) as usize);
    {
        let encoder = image::codecs::png::PngEncoder::new(&mut bytes);
        if let Err(err) = encoder.encode(
            &buffer,
            size,
            size,
            image::ColorType::Rgba8,
        ) {
            error!(%err, "Failed to encode PNG");
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
    }

    ([("Content-Type", "image/png"), ("Cache-Control", "no-store")], bytes).into_response()
}

fn iterate_point(cx: f64, cy: f64, max_iter: u32) -> u32 {
    let mut zx = 0.0;
    let mut zy = 0.0;
    let mut iter = 0;

    while zx * zx + zy * zy <= 4.0 && iter < max_iter {
        let xtemp = zx * zx - zy * zy + cx;
        zy = 2.0 * zx * zy + cy;
        zx = xtemp;
        iter += 1;
    }

    iter
}

fn palette(name: &str, iter: u32, max_iter: u32) -> [u8; 3] {
    if iter >= max_iter {
        return [5, 5, 15];
    }

    let t = iter as f64 / max_iter as f64;
    match name.to_ascii_lowercase().as_str() {
        "ember" | "fire" => hsv_to_rgb(0.03 + t * 0.07, 0.9, 0.9 - t * 0.3),
        "ocean" | "ice" => hsv_to_rgb(0.55 + t * 0.2, 0.7, 0.6 + t * 0.3),
        "rainbow" => hsv_to_rgb((t * 3.0).fract(), 0.85, 1.0),
        _ => hsv_to_rgb(0.65 + t * 0.25, 0.6, 0.8 - t * 0.2),
    }
}

fn hsv_to_rgb(h: f64, s: f64, v: f64) -> [u8; 3] {
    let h = h.fract();
    let i = (h * 6.0).floor();
    let f = h * 6.0 - i;
    let p = v * (1.0 - s);
    let q = v * (1.0 - f * s);
    let t = v * (1.0 - (1.0 - f) * s);
    let (r, g, b) = match (i as i32) % 6 {
        0 => (v, t, p),
        1 => (q, v, p),
        2 => (p, v, t),
        3 => (p, q, v),
        4 => (t, p, v),
        _ => (v, p, q),
    };
    [
        (r * 255.0).round() as u8,
        (g * 255.0).round() as u8,
        (b * 255.0).round() as u8,
    ]
}
