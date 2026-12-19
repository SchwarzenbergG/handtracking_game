# Gesture evaluation

Source: `python -m trainer.make_synthetic`. These rows are jittered fixtures, not a camera capture. The live page keeps the geometric rule until a real capture is trained into `web/models/gesture.json`.

Hold-out: files ending in _b.jsonl.

Train rows: 80. Test rows: 48.

| label | precision | recall | support |
| --- | --- | --- | --- |
| none | 1.000 | 1.000 | 24 |
| web | 1.000 | 1.000 | 24 |

Confusion, rows are the true label:

```
none web
none 24 0
web 0 24
```

Share of true `web` runs of at least 8 frames that stay `web` for 8 frames: 1.000 (1 run).
