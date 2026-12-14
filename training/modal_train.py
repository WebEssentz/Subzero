"""
Train the HKDA model on a Modal B300, launched from your laptop.

One-time setup (on your laptop):
    pip install modal
    modal setup

Start / resume training (from the folder holding both files):
    modal run --detach modal_train.py

--detach = the job keeps running on Modal's servers even if you close the
terminal or shut your laptop. If the job ever stops (24h Function limit,
crash), run the same command again and it resumes from the last saved model
weights (the optimizer and training counters restart).

Watch logs:       modal app logs hkda-train      (or modal.com/apps)
List checkpoints: modal volume ls hkda-checkpoints
Download latest:  modal volume get hkda-checkpoints scrabble_b300_latest.pt .
"""
import modal

app = modal.App("hkda-train")

image = (
    modal.Image.debian_slim(python_version="3.12")
    # B300 needs CUDA 13+, so install the CUDA 13 build of PyTorch
    .pip_install("torch", index_url="https://download.pytorch.org/whl/cu130")
    .pip_install("numpy", "transformers", "datasets")
    .env({"PYTHONUNBUFFERED": "1", "CKPT_DIR": "/ckpt"})
    # keep this last so editing the script doesn't rebuild the pip layers
    .add_local_file("hkda_train.py", "/root/hkda_train.py")
)

ckpt_vol = modal.Volume.from_name("hkda-checkpoints", create_if_missing=True)
hf_cache = modal.Volume.from_name("hkda-hf-cache", create_if_missing=True)


@app.function(
    image=image,
    gpu="B300",
    timeout=24 * 60 * 60,  # 24h = max for one Function run
    volumes={"/ckpt": ckpt_vol, "/root/.cache/huggingface": hf_cache},
    retries=modal.Retries(max_retries=5, initial_delay=0.0),  # auto-resume after a crash/timeout
)
def train():
    import runpy

    ckpt_vol.reload()

    def on_checkpoint():
        ckpt_vol.commit()  # make the checkpoint durable right away

    try:
        runpy.run_path(
            "/root/hkda_train.py",
            run_name="__main__",
            init_globals={"on_checkpoint": on_checkpoint},
        )
    finally:
        ckpt_vol.commit()


@app.local_entrypoint()
def main():
    train.remote()