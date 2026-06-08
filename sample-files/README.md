# Telecom Field Tech — Sample Files

This directory contains sample files for testing and demonstration purposes.

## Files

### `Field-AI-Demo-Guide.docx`
Leadership demo guide with setup instructions, architecture overview, and 3 test scenarios.

### `sample-work-order.json`
A complete AI-generated work order showing the output of the diagnostic pipeline.

## Test Scenario Images

Located in `test-scenarios/` — these are PNG images with clear equipment labels optimized for Windows OCR:

| File | Equipment | Use Case |
|------|-----------|----------|
| `scenario1-fiber-splice.png` | Corning OptiSheath Multiport Terminal 8 | Fiber optic splice fault |
| `scenario2-network-switch.png` | Cisco Nexus 9336C-FX2 | Data center switch failure |
| `scenario3-radio-unit.png` | Ericsson AIR 6449 B77 | 5G cell tower radio unit |

## Built-in Sample Labels

The app also includes quick-load JSON samples (under "Try a sample label"):
1. **Fiber Optic Panel** — Corning 24-port SC/APC patch panel
2. **Network Switch** — Cisco Catalyst 9300 aggregation switch
3. **Power Unit** — APC Smart-UPS 3000VA rack-mount UPS

## Creating Your Own Test Images

To test with real OCR, photograph any equipment label containing:
- Equipment ID / Asset Tag
- Manufacturer and Model
- Serial Number
- Installation Date
- Location Information
- Technical Specifications

The Windows AI OCR engine will extract text from the image locally on your device.
