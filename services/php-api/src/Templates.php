<?php
declare(strict_types=1);

namespace App;

final class Templates
{
    public static function all(): array
    {
        return [
            'signal-plotter' => [
                'key' => 'signal-plotter',
                'name' => 'Signal Plotter & Spectral Analysis',
                'description' => 'Multi-file NumPy, SciPy & Matplotlib harmonic analyzer with inline dark charts and Pandas telemetry.',
                'entrypoint' => 'main.py',
                'files' => [
                    [
                        'path' => 'main.py',
                        'content' => <<<'PY'
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from signal_utils import synthesize_signal, compute_spectrum

print("Initializing harmonic signal synthesizer...")

sample_rate = 400
duration = 2.0
t, clean_wave, noisy_wave = synthesize_signal(sample_rate, duration)
freqs, power = compute_spectrum(noisy_wave, sample_rate)

# Compute summary telemetry table
peak_idx = int(np.argmax(power))
summary = pd.DataFrame([
    {"metric": "Peak Frequency (Hz)", "value": round(float(freqs[peak_idx]), 2), "unit": "Hz"},
    {"metric": "RMS Amplitude", "value": round(float(np.sqrt(np.mean(noisy_wave**2))), 4), "unit": "V"},
    {"metric": "SNR Estimate", "value": round(float(10 * np.log10(np.var(clean_wave) / np.var(noisy_wave - clean_wave))), 2), "unit": "dB"},
    {"metric": "Samples Processed", "value": len(t), "unit": "pts"},
])

print("\nSignal Telemetry Summary:")
print(summary.to_string(index=False))

# Render dark-mode styled Matplotlib visualization (auto-captured in Plots & Data tab!)
plt.style.use("dark_background")
fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.5, 5.8), dpi=140)
fig.patch.set_facecolor("#090D16")

for ax in (ax1, ax2):
    ax.set_facecolor("#0F172A")
    ax.grid(color="#1E293B", linestyle="--", linewidth=0.7, alpha=0.8)

ax1.plot(t[:180], noisy_wave[:180], color="#38BDF8", alpha=0.55, linewidth=1.1, label="Observed Signal")
ax1.plot(t[:180], clean_wave[:180], color="#818CF8", linewidth=2.0, label="Clean Carrier (7 Hz + 19 Hz)")
ax1.set_title("Time-Domain Waveform", color="#F8FAFC", fontsize=11, pad=8)
ax1.set_xlabel("Time (s)", color="#94A3B8")
ax1.set_ylabel("Amplitude", color="#94A3B8")
ax1.legend(framealpha=0.25)

mask = freqs <= 45
ax2.fill_between(freqs[mask], power[mask], color="#6366F1", alpha=0.35)
ax2.plot(freqs[mask], power[mask], color="#A5B4FC", linewidth=1.8)
ax2.set_title("FFT Power Spectral Density", color="#F8FAFC", fontsize=11, pad=8)
ax2.set_xlabel("Frequency (Hz)", color="#94A3B8")
ax2.set_ylabel("Magnitude", color="#94A3B8")

plt.tight_layout(pad=1.6)
plt.show()

print("\nDone! Inspect the rendered plot in the Plots & Data tab.")
PY,
                    ],
                    [
                        'path' => 'signal_utils.py',
                        'content' => <<<'PY'
import numpy as np
from scipy.fft import rfft, rfftfreq


def synthesize_signal(sample_rate: int = 400, duration: float = 2.0):
    rng = np.random.default_rng(42)
    t = np.linspace(0, duration, int(sample_rate * duration), endpoint=False)
    clean = 1.4 * np.sin(2 * np.pi * 7.0 * t) + 0.75 * np.sin(2 * np.pi * 19.0 * t)
    noise = rng.normal(0, 0.42, size=t.shape)
    return t, clean, clean + noise


def compute_spectrum(signal: np.ndarray, sample_rate: int):
    n = len(signal)
    yf = np.abs(rfft(signal)) * (2.0 / n)
    xf = rfftfreq(n, 1.0 / sample_rate)
    return xf, yf
PY,
                    ],
                    [
                        'path' => 'requirements.txt',
                        'content' => "numpy\npandas\nmatplotlib\nscipy\n",
                    ],
                ],
            ],
            'pandas-explorer' => [
                'key' => 'pandas-explorer',
                'name' => 'Pandas Revenue Explorer',
                'description' => 'Loads a CSV dataset from disk, aggregates monthly SaaS ARR by tier, and visualizes growth.',
                'entrypoint' => 'main.py',
                'files' => [
                    [
                        'path' => 'main.py',
                        'content' => <<<'PY'
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("revenue.csv")
print("Loaded dataset preview:")
print(df.head(6).to_string(index=False))

summary = df.groupby("tier", as_index=False).agg(
    total_mrr=("mrr_usd", "sum"),
    avg_seats=("seats", "mean"),
    accounts=("account_id", "count"),
).sort_values("total_mrr", ascending=False)

print("\nTier Performance Breakdown:")
print(summary.to_string(index=False))

plt.style.use("dark_background")
fig, ax = plt.subplots(figsize=(8.6, 4.6), dpi=140)
fig.patch.set_facecolor("#090D16")
ax.set_facecolor("#0F172A")

colors = ["#818CF8", "#38BDF8", "#34D399"]
bars = ax.bar(summary["tier"], summary["total_mrr"], color=colors[:len(summary)], width=0.52)
ax.set_title("Monthly Recurring Revenue by Plan Tier", color="#F8FAFC", fontsize=12, pad=10)
ax.set_ylabel("Total MRR (USD)", color="#94A3B8")
ax.grid(axis="y", color="#1E293B", linestyle="--", linewidth=0.7)

for bar in bars:
    val = bar.get_height()
    ax.text(bar.get_x() + bar.get_width() / 2, val + 250, f"${val:,.0f}", ha="center", color="#E2E8F0", fontsize=9)

plt.tight_layout()
plt.show()
PY,
                    ],
                    [
                        'path' => 'revenue.csv',
                        'content' => <<<'CSV'
account_id,tier,seats,mrr_usd,month
acc_101,Enterprise,42,4200,2026-09
acc_102,Pro,12,720,2026-09
acc_103,Starter,4,120,2026-09
acc_104,Enterprise,65,6500,2026-10
acc_105,Pro,18,1080,2026-10
acc_106,Pro,24,1440,2026-10
acc_107,Starter,6,180,2026-11
acc_108,Enterprise,80,8000,2026-11
acc_109,Pro,30,1800,2026-11
CSV,
                    ],
                    [
                        'path' => 'requirements.txt',
                        'content' => "pandas\nmatplotlib\n",
                    ],
                ],
            ],
            'interactive-cli' => [
                'key' => 'interactive-cli',
                'name' => 'Interactive Streaming CLI',
                'description' => 'Demonstrates real-time WebSocket stdout streaming and live interactive stdin prompts.',
                'entrypoint' => 'main.py',
                'files' => [
                    [
                        'path' => 'main.py',
                        'content' => <<<'PY'
import time

print("PyStudio Interactive Runtime Ready", flush=True)
name = input("Enter your developer handle: ").strip() or "builder"
print(f"Welcome aboard, {name}! Running live telemetry stream...\n", flush=True)

tasks = ["Mounting workspace", "Loading .venv packages", "Warming JIT metrics", "Finalizing checks"]
for idx, task in enumerate(tasks, start=1):
    time.sleep(0.35)
    print(f"[{idx}/{len(tasks)}] {task}... OK", flush=True)

count_raw = input("\nHow many Fibonacci numbers should I compute? [8]: ").strip()
n = int(count_raw) if count_raw.isdigit() else 8

seq = []
a, b = 0, 1
for _ in range(max(1, min(n, 30))):
    seq.append(a)
    a, b = b, a + b

print("Result:", seq)
PY,
                    ],
                    [
                        'path' => 'requirements.txt',
                        'content' => "",
                    ],
                ],
            ],
            'blank' => [
                'key' => 'blank',
                'name' => 'Blank Python 3.12 Project',
                'description' => 'Clean Python 3.12 entrypoint ready for scripts and custom .venv libraries.',
                'entrypoint' => 'main.py',
                'files' => [
                    [
                        'path' => 'main.py',
                        'content' => <<<'PY'
import sys

print(f"Python {sys.version.split()[0]} ready in PyStudio!")
PY,
                    ],
                    [
                        'path' => 'requirements.txt',
                        'content' => "",
                    ],
                ],
            ],
        ];
    }

    public static function get(string $key): array
    {
        $all = self::all();
        return $all[$key] ?? $all['signal-plotter'];
    }
}

