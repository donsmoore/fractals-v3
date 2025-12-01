use wasm_bindgen::prelude::*;

const TAU: f64 = std::f64::consts::PI * 2.0;

cfg_if::cfg_if! {
    if #[cfg(feature = "console_error_panic_hook")] {
        fn set_panic_hook() {
            console_error_panic_hook::set_once();
        }
    } else {
        fn set_panic_hook() {}
    }
}

#[cfg(feature = "wee_alloc")]
#[global_allocator]
static ALLOC: wee_alloc::WeeAlloc = wee_alloc::WeeAlloc::INIT;

#[wasm_bindgen]
pub fn compute(
    width: u32,
    height: u32,
    center_x: f64,
    center_y: f64,
    scale: f64,
    max_iter: u32,
    palette: &str,
    fractal_kind: &str,
    color_phase: f64,
) -> Vec<u8> {
    set_panic_hook();

    let width = width.max(1);
    let height = height.max(1);
    let max_iter = max_iter.max(32);
    let palette = Palette::from_str(palette);
    let fractal_mode = FractalMode::from_str(fractal_kind);
    let phase_norm = (color_phase / TAU).fract();

    let mut pixels = vec![0u8; (width as usize) * (height as usize) * 4];

    let aspect = height as f64 / width as f64;
    let span_x = if scale <= 0.0 { 3.5 } else { scale };
    let span_y = span_x * aspect;
    let start_x = center_x - span_x / 2.0;
    let start_y = center_y - span_y / 2.0;

    for y in 0..height {
        let cy = start_y + (y as f64 / height as f64) * span_y;
        for x in 0..width {
            let cx = start_x + (x as f64 / width as f64) * span_x;
            let iter = iterate_point(cx, cy, max_iter, &fractal_mode);
            let offset = ((y * width + x) * 4) as usize;
            let color = palette.color(iter, max_iter, phase_norm);
            pixels[offset] = color[0];
            pixels[offset + 1] = color[1];
            pixels[offset + 2] = color[2];
            pixels[offset + 3] = 255;
        }
    }

    pixels
}

fn iterate_point(cx: f64, cy: f64, max_iter: u32, mode: &FractalMode) -> u32 {
    let (mut zx, mut zy, c_re, c_im) = match *mode {
        FractalMode::Mandelbrot => (0.0, 0.0, cx, cy),
        FractalMode::Julia { c_re, c_im } => (cx, cy, c_re, c_im),
    };

    let mut iter = 0;

    while zx * zx + zy * zy <= 4.0 && iter < max_iter {
        let xtemp = zx * zx - zy * zy + c_re;
        zy = 2.0 * zx * zy + c_im;
        zx = xtemp;
        iter += 1;
    }

    if iter < max_iter {
        let zn = (zx * zx + zy * zy).sqrt();
        let smooth = iter as f64 - zn.ln().ln() / std::f64::consts::LN_2;
        smooth.max(0.0) as u32
    } else {
        max_iter
    }
}

#[derive(Clone, Copy)]
enum FractalMode {
    Mandelbrot,
    Julia { c_re: f64, c_im: f64 },
}

impl FractalMode {
    fn from_str(input: &str) -> Self {
        match input.to_ascii_lowercase().as_str() {
            "julia" => FractalMode::Julia {
                c_re: -0.70176,
                c_im: -0.3842,
            },
            _ => FractalMode::Mandelbrot,
        }
    }
}

#[derive(Clone, Copy)]
enum Palette {
    Aurora,
    Ember,
    Ocean,
    Rainbow,
}

impl Palette {
    fn from_str(input: &str) -> Self {
        match input.to_ascii_lowercase().as_str() {
            "ember" | "fire" => Palette::Ember,
            "ocean" | "ice" => Palette::Ocean,
            "rainbow" => Palette::Rainbow,
            _ => Palette::Aurora,
        }
    }

    fn color(self, iter: u32, max_iter: u32, phase: f64) -> [u8; 3] {
        if iter >= max_iter {
            return [3, 6, 16];
        }

        let t = iter as f64 / max_iter as f64;
        match self {
            Palette::Aurora => {
                let hue = palette_hue(t, 0.6, 1.0, 2.2, phase);
                let sat = clamp01(0.5 + 0.4 * (1.0 - t));
                let val = clamp01(0.65 + 0.3 * (1.0 - t));
                hsv_to_rgb(hue, sat, val)
            }
            Palette::Ember => {
                let hue = palette_hue(t, 0.02, 0.13, 3.0, phase);
                let sat = clamp01(0.8 + 0.15 * (1.0 - t));
                let val = clamp01(0.8 - 0.2 * t);
                hsv_to_rgb(hue, sat, val)
            }
            Palette::Ocean => {
                let hue = palette_hue(t, 0.45, 0.65, 2.5, phase);
                let sat = clamp01(0.6 + 0.3 * (1.0 - t));
                let val = clamp01(0.7 + 0.2 * (1.0 - t));
                hsv_to_rgb(hue, sat, val)
            }
            Palette::Rainbow => {
                let hue = (t * 5.0 + phase).fract();
                hsv_to_rgb(hue, 0.85, 1.0)
            }
        }
    }
}

fn palette_hue(t: f64, start: f64, end: f64, cycles: f64, phase: f64) -> f64 {
    let span = if end >= start {
        end - start
    } else {
        (end + 1.0) - start
    };

    (start + (t * cycles + phase).fract() * span).fract()
}

fn clamp01(v: f64) -> f64 {
    if v <= 0.0 {
        0.0
    } else if v >= 1.0 {
        1.0
    } else {
        v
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
