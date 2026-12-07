import numpy as np, librosa, json
from scipy.signal import butter, sosfilt
y, sr = librosa.load("public/audio/bgm.mp3", sr=22050, mono=True)
tempo, beats = librosa.beat.beat_track(y=y, sr=sr, tightness=400, units="time")
i = np.arange(len(beats)); A = np.vstack([i, np.ones_like(i)]).T
(T, t0), *_ = np.linalg.lstsq(A, beats, rcond=None)
res = beats - (t0 + i*T)
while t0 - T > 0: t0 -= T
print(f"BPM={60/T:.3f} t0={t0:.4f} T={T:.5f} resid max {np.abs(res).max()*1000:.0f}ms med {np.median(np.abs(res))*1000:.1f}ms")
def band_env(lo, hi):
    sos = butter(4, [lo, hi], btype="band", fs=sr, output="sos")
    env = librosa.onset.onset_strength(y=sosfilt(sos, y), sr=sr)
    return env, librosa.times_like(env, sr=sr)
kick, tt = band_env(40, 160)
on = librosa.onset.onset_detect(onset_envelope=kick, sr=sr, units="time")
# coverage of kick onsets on integer beats
d = [(o - t0)/T for o in on]; frac = np.array([x - round(x) for x in d])
print("kick onsets", len(on), "on-beat share", np.mean(np.abs(frac) < 0.1), "half-beat share", np.mean(np.abs(np.abs(frac)-0.5) < 0.1))
mae = np.mean(np.abs(frac[np.abs(frac)<0.1]))*T*1000; print("mean abs ms", mae)
rms = librosa.feature.rms(y=y)[0]; rt = librosa.times_like(rms, sr=sr)
nb = int((len(y)/sr - t0)/T)
# per 8-bar (32 beat) energy
for bar in range(0, nb, 16):
    a, b = t0 + bar*T, t0 + (bar+16)*T
    m = rms[(rt>=a)&(rt<b)].mean() if ((rt>=a)&(rt<b)).any() else 0
    k = kick[(tt>=a)&(tt<b)].mean() if ((tt>=a)&(tt<b)).any() else 0
    print(f"b{bar:4d} {a:7.2f}s rms {m:.3f} kick {k:.2f}")
json.dump({"bpm": 60/T, "t0": t0, "T": T, "beats": beats.tolist(), "kicks": on.tolist(), "rms": rms[::10].tolist()}, open("analysis/beat_data.json","w"))
