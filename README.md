# PMIS Smart Allocation

A web app that allocates internships fairly for the PM Internship Scheme (PMIS). Students get internships ranked for
their profile, companies post openings and process candidates, and the scheme admin fills the seats with a modified
Gale–Shapley stable matching that gives priority to under-represented students.

![Short preview of the app](docs/preview.gif)

**[Watch the demo video](#demo-video)** · **[Demo guide with all logins](DEMO.md)** ·
**[Full project report](REPORT.md)**

> Student project by **Mayank** and **Himanshu**. This is not the official PM Internship Scheme portal.

## Demo video

The complete workflow in 5 minutes, without sound:

https://github.com/user-attachments/assets/c6d7a18a-9065-4ecc-b1bc-745d748ad3f4

Download: [full quality](docs/pmis-demo.mp4?raw=true) (21 MB) or [small](docs/pmis-demo-small.mp4?raw=true) (9 MB).

## Version 2

This is the new version of our earlier PMIS project, rebuilt as a separate repository:

- A completely new web app, in place of the old HTML pages.
- A corrected workflow: each step is possible only at the right stage, and a student can accept only one offer.
- Students can decline a seat, and every released seat is re-allocated at once.
- A ready-made demo, automatic tests and a full report.

## What it does

- **Explained matching.** Every score shows its parts: skills, marks, location, mode, sector and scheme priority.
- **Machine learning ranking.** Saved models estimate internship success, offer acceptance and opportunity gap.
  Sentence embeddings compare the student's profile with the internship by meaning.
- **Stable matching.** The admin can allocate one student, one internship, or all internships at once.
- **Fairness built in.** First-time interns and rural, aspirational-district, low-income and reserved-category students
  get priority through policy targets.
- **No wasted seats.** When a seat is rejected, declined or released, the next ranked student gets it at once.
- **One accepted offer per student.** A student can hold several allocations but accept only one offer.

## How it works

```mermaid
flowchart LR
  A[Company posts<br/>an internship] --> B[Students apply and<br/>order preferences]
  B --> C[Admin runs<br/>the allocation]
  C --> D[Company interviews<br/>and verifies]
  D --> E[Company sends<br/>the final offer]
  E --> F[Student accepts<br/>one offer]
  D -- rejected --> C
  E -- declined --> C
```

| Student | Admin |
|---|---|
| ![Internships ranked for a student](docs/student.png) | ![Ranked applicants of an internship](docs/admin.png) |

## Run it on Windows

You need [Python 3.11](https://www.python.org/downloads/) and [Node.js](https://nodejs.org) 22.18 or newer.

1. Download or clone this repository.
2. Double-click **`setup.bat`** once. It installs everything inside the project folder and can take several minutes.
3. Double-click **`start-demo.bat`** and log in with an account from the [demo guide](DEMO.md).

To start with an empty database instead, create an admin and use `start.bat`:

```
.venv\Scripts\python tools\create_admin.py you@example.com
```

<details>
<summary>Run it on Linux or macOS (not tested)</summary>

```
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm ci && npm run build
.venv/bin/python tools/seed_demo.py
PMIS_DB=data/demo.db PORT=5070 .venv/bin/python app.py
```

</details>

## Built with

| Part | Technology |
|---|---|
| Backend | Python, Flask, SQLite |
| Matching and ML | scikit-learn, XGBoost, sentence-transformers (all-MiniLM-L6-v2), modified Gale–Shapley |
| Frontend | TypeScript, Preact, GSAP, Lottie |
| Tests | pytest |

## The models

This is a short overview. The [report](REPORT.md#7-the-machine-learning-models) explains each model in detail.

For each target, four models were compared: Logistic Regression, Random Forest, Gradient Boosting and XGBoost.
The one with the best validation F1 was saved. Students were split into 245 for training, 52 for validation and
53 for testing, so no student appears in more than one group. Test results of the saved models:

| Target | Model | Accuracy | F1 | ROC AUC |
|---|---|---|---|---|
| Internship success | Random Forest | 0.87 | 0.75 | 0.95 |
| Opportunity gap | XGBoost | 0.89 | 0.82 | 0.93 |
| Offer acceptance | Random Forest | 0.80 | 0.70 | 0.87 |

**Limits:** real PMIS student records are not public, so the student profiles and outcomes used for training are
synthetic, created with fixed rules and some random variation. These results show that the method works on simulated
data. They do not predict real internship outcomes. The training data and training scripts are not part of this repository.

## Project structure

```
app.py              Flask API, also serves the web app
matching.py         scoring, ranking and allocation
db.py               database tables
research_engine/    features, model prediction, policy targets, stable matching
research_outputs/   saved models, their results and charts
web/                frontend (Preact and TypeScript)
tools/              web build, demo data, create an admin
tests/              tests of the API and the complete workflow
docs/               demo video (small and full quality) and pictures
REPORT.md           how everything works, and why
DEMO.md             demo logins and guided workflow
```

Run the tests with `.venv\Scripts\python -m pytest tests -q`.

## Authors

- **Mayank** ([@Mayank-1708](https://github.com/Mayank-1708))
- **Himanshu** ([@Himanshu-1708](https://github.com/Himanshu-1708))
