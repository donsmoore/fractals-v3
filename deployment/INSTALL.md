# Fractal Explorer v3 Deployment (Ubuntu 22.04)

These steps assume Apache is already serving other sites on the host. Adjust paths if you host under `/var/www/html/donsmoore.com/fractals/v3/`.

## 1. Install Rust + wasm-pack
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
rustup toolchain install stable
rustup default stable
cargo install wasm-pack
```

## 2. Clone the repository
```bash
sudo mkdir -p /var/www/html/fractals
cd /var/www/html/fractals
sudo git clone git@github.com:donsmoore/fractals-v3.git v3
cd v3
```

## 3. Build the WebAssembly frontend bundle
```bash
cd frontend/wasm
./build.sh
```
This places `fractal_wasm.js` + `.wasm` under `frontend/static/wasm/`.

## 4. Build the Rust backend
```bash
cd ../../backend
cargo build --release
sudo install -m 755 target/release/fractal_backend /usr/local/bin/fractal-v3-backend
```

## 5. Configure Apache
```bash
sudo cp deployment/apache.conf /etc/apache2/sites-available/fractals-v3.conf
sudo a2ensite fractals-v3.conf
sudo systemctl reload apache2
```
For SSL vhosts, include the same alias/proxy block inside the HTTPS `<VirtualHost>`.

## 6. Install the systemd service
```bash
sudo cp deployment/systemd-fractal-v3.service /etc/systemd/system/fractal-v3.service
sudo systemctl daemon-reload
sudo systemctl enable fractal-v3.service
sudo systemctl start fractal-v3.service
```

## 7. Smoke tests
- Browser: `http://<host>/fractals/v3/`
- API: `curl -o /tmp/tile.png "http://127.0.0.1:8081/api/tile?size=512&iterations=1500"`

If everything looks good, wire DNS/SSL as needed and monitor with `journalctl -u fractal-v3.service -f`.
