# PMIS Smart Allocation: complete project report

This report explains the whole system from the beginning: the problem, the workflow, the scoring, the machine learning
models, the allocation algorithm, the web app, and the reason behind each choice. No earlier knowledge of the project
is needed.

To use the app while reading, follow the [demo guide](DEMO.md). To see it first, watch the
[demo video](docs/pmis-demo-small.mp4).

## Contents

1. [Summary](#1-summary)
2. [The problem](#2-the-problem)
3. [The complete workflow](#3-the-complete-workflow)
4. [System architecture](#4-system-architecture)
5. [What is used and why](#5-what-is-used-and-why)
6. [From a profile to a ranking](#6-from-a-profile-to-a-ranking)
7. [The machine learning models](#7-the-machine-learning-models)
8. [The allocation algorithm](#8-the-allocation-algorithm)
9. [Re-allocation](#9-re-allocation)
10. [Fairness](#10-fairness)
11. [Database](#11-database)
12. [Backend and security](#12-backend-and-security)
13. [Web app](#13-web-app)
14. [Results](#14-results)
15. [Testing](#15-testing)
16. [Limits and future work](#16-limits-and-future-work)
17. [Where to find things in the code](#17-where-to-find-things-in-the-code)
18. [Glossary](#18-glossary)

---

## 1. Summary

PMIS Smart Allocation is a web app that decides which student gets which internship.

- **Students** fill in one profile, see internships ranked for them, apply, and order their applications by preference.
- **Companies** post internships. They interview and verify the students allocated to them, and send final offers.
- **The scheme admin** runs the allocation, which fills the seats.

Three ideas do the main work:

1. **Scoring.** Each student and internship pair is compared using skills, meaning of the text, marks, preferences and
   three machine learning models.
2. **Stable matching.** A modified Gale–Shapley algorithm fills the seats using the students' preferences, the ranking
   and the number of seats, with priority for under-represented groups.
3. **Re-allocation.** When a seat becomes free, the next suitable student gets it immediately.

## 2. The problem

The PM Internship Scheme connects young people with internships in companies. A scheme like this has several problems to
solve at once:

| Problem | What goes wrong with a simple approach |
|---|---|
| Many students want the same seats | "First come, first served" rewards speed, not fit |
| Skills are written in different ways | A keyword search treats "ML" and "machine learning" as different |
| Students and companies want different things | Ranking by marks alone ignores what students prefer |
| Some groups have fewer opportunities | Ranking by score alone can leave rural or first-time candidates behind |
| Students decline and companies reject | Seats stay empty unless someone fills them again by hand |
| People want to know why | A result without reasons is hard to trust |

A normal recommendation system only answers "which internships suit this student?". This project goes further and answers
"who gets each seat?", while respecting seat limits, preferences and fairness.

## 3. The complete workflow

```mermaid
sequenceDiagram
  participant C as Company
  participant S as Student
  participant A as Admin
  participant E as Matching engine
  C->>E: Posts an internship with skills and seats
  S->>E: Fills in the profile
  E-->>S: Internships ranked by match, with reasons
  S->>E: Applies and orders the preferences
  A->>E: Runs the allocation
  E-->>C: Allocated students
  C->>S: Interview, then verification
  C->>S: Final offer
  S->>E: Accepts one offer
  E-->>E: Frees the other seats and re-allocates them
```

### Step by step

| Step | Who | What happens | Why it is done this way |
|---|---|---|---|
| 1 | Company | Posts role, skills, seats, mode, location, minimum CGPA | These are the facts needed for matching |
| 2 | Student | Fills in one profile | One profile is used for every internship, so nothing is typed twice |
| 3 | App | Checks eligibility and ranks open internships | The student sees early what fits, and why |
| 4 | Student | Applies and sets the preference order | Stable matching needs to know what the student wants most |
| 5 | Admin | Allocates one student, one internship, or everything | A person stays in control of an important decision |
| 6 | Company | Schedules an interview, then verifies or rejects | A score cannot check documents or meet the person |
| 7 | Company | Sends the final offer | Only verified students can get an offer |
| 8 | Student | Accepts **one** offer, or declines | One student should not block several seats |
| 9 | App | Gives free seats to the next student | No seat is wasted and nobody has to notice it first |

### Status of an application

Every application has one status. Each action is allowed only from the correct status, so steps cannot be skipped by
mistake.

```mermaid
stateDiagram-v2
  [*] --> pending: student applies
  pending --> allocated: admin allocates
  allocated --> interview_scheduled: company schedules
  allocated --> verified: company verifies
  interview_scheduled --> verified: company verifies
  verified --> successful: company sends offer
  successful --> accepted: student accepts
  allocated --> rejected
  interview_scheduled --> rejected
  verified --> rejected
  successful --> rejected: student declines
  pending --> rejected: student accepted another offer
  accepted --> [*]
  rejected --> [*]
```

`rejected` means *closed*. It is used when a company rejects, when a student declines, and when a student accepts
another offer. A note stored with the application says which one it was, and the screens show the right words.

### Eligibility

A student must be **21 to 24 years old** and **not employed full-time**. The profile form also does not accept a
master's degree. Eligibility is a yes/no rule and not part of the score, because a high score must never make an
ineligible person eligible. It is checked again at the moment of allocation.

### Several allocations, one acceptance

A student can hold allocations or offers from several companies. This lets the student compare real options, as in the
real scheme. But only one offer can be accepted. On acceptance, all the other applications close and any seats they held
go to other students. This is fair in both directions: free choice for the student, and no blocked seats for others.

## 4. System architecture

```mermaid
flowchart TB
  subgraph Browser
    UI[Web app<br/>Preact + TypeScript]
  end
  subgraph Server["Python server"]
    API[app.py<br/>Flask API, login, rules]
    M[matching.py<br/>scoring, ranking, allocation]
    RE[research_engine<br/>features, model prediction,<br/>policy, stable matching]
  end
  DB[(SQLite database)]
  PKL[Saved models]
  EMB[Sentence model<br/>all-MiniLM-L6-v2]
  UI <-- JSON --> API
  API --> M
  API <--> DB
  M <--> DB
  M --> RE
  M --> PKL
  M --> EMB
```

The parts have separate jobs:

- **The web app** only shows data and sends actions. It makes no decisions.
- **`app.py`** checks who is logged in, checks the input and controls which action is allowed when.
- **`matching.py`** calculates scores and decides who gets the seats.
- **`research_engine/`** contains the building blocks: features, predictions, policy targets and the matching algorithm.

**Why separate them?** The rules stay on the server, so nobody can change them from the browser. The matching can be
tested without a browser, and the design can change without touching the algorithm.

## 5. What is used and why

| Technology | Used for | Why this one |
|---|---|---|
| **Python** | Server, matching, models | The machine learning libraries are in Python, so one language covers everything |
| **Flask** | Web API | Small and clear. The project needs about 30 API addresses, not a large framework |
| **SQLite** | Database | One file, nothing to install, supports transactions. Enough for a demo on one computer |
| **scikit-learn** | TF-IDF, Random Forest, other models | Standard, well-tested library for models on tables of data |
| **XGBoost** | Opportunity-gap model | Strong on table data, and it won the comparison for this target |
| **sentence-transformers** | Comparing text by meaning | Understands related words, not just equal ones |
| **all-MiniLM-L6-v2** | The sentence model itself | Small (about 92 MB) and fast without a graphics card. It runs on the user's computer, so profiles are not sent to another service |
| **Modified Gale–Shapley** | Filling the seats | Uses the preferences of both sides and seat limits |
| **Preact + TypeScript** | Screens | Preact is a very small version of React. TypeScript finds many mistakes before the app runs |
| **GSAP and Lottie** | Animations | The scroll story on the home page explains the algorithm visually |
| **pytest** | Tests | Simple tests of the API and the full workflow |

**Why no deep learning model of our own?** The data is a small table with fewer than 15 features per pair. For this kind
of data, tree-based models work well, train in seconds and are easier to explain. Deep learning is used only where it
helps, in the ready-made sentence model that reads text.

## 6. From a profile to a ranking

This is the path for one student and one internship:

```mermaid
flowchart LR
  P[Student profile] --> SK[Skill similarity]
  I[Internship] --> SK
  P --> SE[Meaning similarity]
  I --> SE
  P --> PF[Mode, location, sector fit]
  I --> PF
  SK --> ML[3 ML models]
  SE --> ML
  PF --> ML
  ML --> AI[AI rank score<br/>decides the order]
  SK --> AI
  SE --> AI
  AI --> R[Ranking]
  ML --> MS[Match score out of 100<br/>shown to people]
```

### 6.1 Skill similarity

People write the same skill in different ways, so the text is prepared first:

1. **Cleaning.** Lower case, extra symbols removed, split at commas.
2. **Synonyms.** `ml` becomes `machine learning`, `reactjs` becomes `react`, `mysql` becomes `sql`.
3. **Related skills.** A small skill map adds connected skills. For example, `pandas` adds `python` and `data analysis`.

Then two measures are combined:

```
combined         = 0.7 × TF-IDF cosine similarity + 0.3 × (shared skills / required skills)
skill similarity = the larger of  combined  and  (shared skills / required skills)
```

- **TF-IDF** turns text into numbers and gives rare words more weight. **Cosine similarity** compares two such lists of
  numbers: 1 means the same direction, 0 means nothing in common.
- **Shared / required skills** answers a simple question: how much of what the company wants does the student have?

**Why take the larger value?** A student who has all the required skills, plus many others, should not lose points for
the additional skills.

### 6.2 Similarity of meaning

Skill lists miss connections that are not in the skill map. So the student's skills, branch, interests and preferences
are written as one text, and the internship's title, skills, sector, location and mode as another. The sentence model
turns each text into an **embedding**, a list of 384 numbers that represents its meaning. Texts with a related meaning
get similar numbers.

A small check with the same model shows the effect:

| Compared with "python data analysis" | Similarity |
|---|---|
| "SQL reporting and dashboards" | 0.22 |
| "welding and metal fabrication" | 0.04 |

No word is shared in either case, but the model still finds the first one closer.

**If the sentence model is not installed**, the app uses the TF-IDF value instead. It becomes less precise but keeps
working.

### 6.3 Preference fit

| Feature | Value |
|---|---|
| Mode | 1.0 if equal, otherwise 0.45 |
| Sector | 1.0 if equal, otherwise 0.45 |
| Location | 1.0 if equal, 0.75 if city or state matches, otherwise 0.375 |
| Preference rank | 1.0 for the first choice, then 0.1 less for each lower choice |

**Why not 0 for a mismatch?** A different city or mode makes an internship less attractive, but not impossible.

### 6.4 Two scores with two jobs

The app calculates two scores, and it is important not to mix them up.

**AI rank score (0 to 1): decides the order of the applicants**

| Part | Weight | Question it answers |
|---|---|---|
| Internship success (model) | 34% | Is this student likely to do well? |
| Offer acceptance (model) | 22% | Is this student likely to accept? |
| Meaning similarity | 18% | Does the whole profile fit the role? |
| Skill similarity | 14% | Are the required skills there? |
| Policy priority | 12% | Does the scheme want to support this student? |

If two students have the same value, the match score decides, then the student's preference, then the policy priority.

**Match score (0 to 100): explains the fit to people**

| Part | Points |
|---|---|
| Skill fit | 40 |
| CGPA: 15 if the minimum is met, otherwise 5 | 15 |
| 10th and 12th marks: average 80+ gives 8, 60+ gives 6, otherwise 3 | 8 |
| Mode | 8 |
| Location | 8 |
| Sector | 8 |
| First-time intern | 6 |
| Rural area | 2 |
| Aspirational district | 2 |
| SC, ST, OBC or EWS | 2 |
| Letter of recommendation | 1 |
| **Total** | **100** |

"Skill fit" combines: 35% meaning, 25% skills, 20% success model, 10% acceptance model and 10% policy priority.

**Why two scores?** Points out of 100 with a visible breakdown are easy for a student to understand. The AI rank score is
made for one purpose, comparing applicants for the same seat, where the predictions matter most.

**Where do the weights come from?** They were chosen by hand to reflect the importance of each part, not learned from
data. With real results, they could be tuned (see [section 16](#16-limits-and-future-work)).

### 6.5 Worked example

From the [demo guide](DEMO.md): Riya and Ananya both apply for *AI Engineer Intern* (python, machine learning, sql, pandas), which has one
seat.

| | Riya | Ananya |
|---|---|---|
| Skills | python, machine learning, sql, pandas | python, sql, power bi, excel |
| Skill similarity | 1.000 | 0.600 |
| Meaning similarity | 0.819 | 0.648 |
| Success (model) | 0.986 | 0.911 |
| Offer acceptance (model) | 0.987 | 0.984 |
| Policy priority | 0.799 | 0.730 |
| **AI rank score** | **0.936** | **0.814** |
| **Match score** | **91.50** | **84.21** |

Riya's AI rank score, calculated step by step:

```
0.34 × 0.9862 + 0.22 × 0.9874 + 0.18 × 0.8186 + 0.14 × 1.0000 + 0.12 × 0.7990 = 0.936
```

Riya is first because she has every required skill. Ananya is still a good candidate and becomes next in line.

### 6.6 Explanations

Every score comes with its breakdown and with sentences such as "Preferred internship mode matched" or "Below preferred
GPA, but still considered". Students see why an internship fits, and the admin can open **Why this rank** for each
applicant. A decision about someone's career should not be a black box.

## 7. The machine learning models

### 7.1 Three questions, three models

| Model | Question | Selected algorithm |
|---|---|---|
| Internship success | Will the student complete the internship well? | Random Forest |
| Opportunity gap | Has the student had fewer opportunities than others? | XGBoost |
| Offer acceptance | Will the student accept the offer? | Random Forest |

**Why three models and not one?** The questions are different and use different information. Separate models can be
checked, explained and replaced one by one. Each gives a probability between 0 and 1, which is more useful for ranking
than a plain yes or no.

**Features used by each model:**

- **Internship success:** skill similarity, meaning similarity, location, mode, sector and stipend fit, preference fit,
  CGPA, projects, communication, opportunity gap.
- **Opportunity gap:** rural or urban, first generation, previous internship, income group, aspirational district,
  category.
- **Offer acceptance:** location, mode, sector and stipend fit, preference fit, both similarities.

Two features come from related form answers, because the form does not ask for them directly. "First generation" is set
from the college type, and "communication" from whether the student has a letter of recommendation. Stipend fit has a
fixed value of 0.70, because students do not enter an expected stipend.

### 7.2 The training data

Real PMIS records of individual students are not public, because they contain private information. So the training data
was created for this project:

- **350 synthetic students** with random but realistic branches, skills, CGPA and background (fixed random seed 42, so
  the result can be repeated).
- **Internships** based on public AICTE internship listings.
- **12 internships per student**, which gives 4,200 student and internship pairs.
- **Labels** (completed or not, accepted or not, large gap or not) calculated with fixed rules plus a small variation for
  each pair.

The variation matters. Without it, the models could copy the rules perfectly and the test would say nothing. This data
is suitable for building and testing the method. It is **not** evidence about real students.

### 7.3 Training and selection

```mermaid
flowchart LR
  D[4,200 pairs<br/>350 students] --> SP{Split by student}
  SP --> TR[245 students<br/>training]
  SP --> VA[52 students<br/>validation]
  SP --> TE[53 students<br/>test]
  TR --> C[Train 4 algorithms]
  C --> V[Compare on<br/>validation data]
  VA --> V
  V --> B[Train the best one again<br/>on training + validation]
  B --> T[Measure once<br/>on test data]
  TE --> T
  T --> SV[Save the model]
```

**Why split by student?** Each student appears in 12 pairs. If pairs were split at random, the same student would be in
the training and test data, and the results would look better than they are.

**Why three groups?** The validation group chooses the winner and the test group measures it. If one group did both jobs,
the winner would partly be the luckiest one.

**Why these four algorithms?**

| Algorithm | Reason to include it |
|---|---|
| Logistic Regression | Simple starting point. If complex models are not better, they are not needed |
| Random Forest | Average of many decision trees. Handles combinations of features and is hard to overfit |
| Gradient Boosting | Builds trees one after another, each correcting the last one |
| XGBoost | A faster, more controlled form of gradient boosting |

**Why select by F1?** The "yes" answers are the smaller group. A model that always says "no" could have good accuracy and
still be useless. F1 combines two values: how many of the predicted yes answers are right (precision), and how many of
the real ones are found (recall). When F1 was equal, ROC AUC decided.

### 7.4 Results

Validation F1, used to select (best in bold):

| | Success | Opportunity gap | Acceptance |
|---|---|---|---|
| Logistic Regression | 0.798 | 0.792 | 0.710 |
| Random Forest | **0.815** | 0.792 | **0.734** |
| Gradient Boosting | 0.815 | 0.792 | 0.702 |
| XGBoost | 0.802 | **0.792** | 0.727 |

For success, Random Forest was ahead by very little (0.8154 against 0.8146). For the opportunity gap, all four had the
same F1, and XGBoost had the highest ROC AUC.

Test results of the selected models:

| Model | Accuracy | Precision | Recall | F1 | ROC AUC |
|---|---|---|---|---|---|
| Success, Random Forest | 0.870 | 0.701 | 0.797 | 0.746 | 0.949 |
| Opportunity gap, XGBoost | 0.890 | 0.849 | 0.799 | 0.823 | 0.931 |
| Acceptance, Random Forest | 0.800 | 0.783 | 0.632 | 0.700 | 0.868 |

**How to read this:** the four algorithms are close to each other, so the choice of algorithm matters less than the
features. Logistic Regression is nearly as good, which makes sense because the labels were made with simple rules. The
acceptance model misses about 37% of the students who would accept, so it is the weakest of the three.

### 7.5 What the models pay attention to

| Model | Most important features |
|---|---|
| Success | Meaning similarity (39%), skill similarity (37%), sector fit (8%), CGPA (7%) |
| Opportunity gap | Rural or urban (48%), first generation (27%), income group (10%) |
| Acceptance | Preference fit (49%), location fit (27%), meaning similarity (13%) |

This is what one would hope for. Skills matter most for success, and what the student wants matters most for acceptance.
These values are the importances stored in the saved models. The *Model insights* page shows SHAP values for the success
model, which are calculated differently and are therefore slightly different.

Stipend fit, projects and communication have an importance of 0, because they had the same value for every pair in the
training data. The success and acceptance models learned nothing about mode for the same reason. Mode still counts in the
match score.

### 7.6 If a model is missing

If a model file cannot be loaded, the app uses a fixed formula for that value and continues. Allocation should not stop
because of one file.

## 8. The allocation algorithm

### 8.1 Why not simply take the highest scores?

Imagine two internships with one seat each. Riya and Ananya both prefer A, and Riya scores highest for both internships.
If both seats simply go to the highest score, Riya holds two seats and Ananya has none, and Riya can only use one.

The allocation must consider all the preferences and all the seats together. This is the **stable matching problem**,
solved by David Gale and Lloyd Shapley in 1962. Similar methods are used in several countries to assign students to
schools and doctors to hospitals.

A matching is **stable** when no student and company would both prefer each other over what they got. In an unstable
matching, people have a reason to work around the system.

### 8.2 How it works

```mermaid
flowchart TD
  A[Take a student without a seat] --> B{Any internship left<br/>on their list?}
  B -- no --> Z[Student stays pending]
  B -- yes --> C[Student proposes to<br/>the next one]
  C --> D{Suitable for<br/>this internship?}
  D -- no --> A
  D -- yes --> E{Free seat?}
  E -- yes --> F[Seat is held<br/>for the student]
  E -- no --> G{Stronger than the<br/>weakest student there?}
  G -- yes --> H[Takes the seat, the<br/>other student is free again]
  G -- no --> A
  H --> A
  F --> A
```

The seats are only **held** until the end. A student can lose a held seat to a stronger candidate and then tries the next
choice. The process always ends, because no student proposes to the same internship twice.

### 8.3 What was modified

| Standard Gale–Shapley | This project | Why |
|---|---|---|
| One partner each | Several seats per internship | Internships have more than one seat |
| Companies write a preference list | The AI rank score creates it | A company cannot compare hundreds of applicants by hand |
| Everyone is acceptable | Skill similarity must be at least 0.10 | Nobody should get a role with no relation to their skills |
| Only the ranking counts | Priority while policy targets are not met | The scheme wants to reach under-represented groups |

**The policy targets**

| Group | Target share of seats | Priority while below target |
|---|---|---|
| First-time interns | 30% | 0.12 |
| Rural | 25% | 0.10 |
| Aspirational district | 10% | 0.08 |
| Low income | 10% | 0.06 |
| SC, ST, OBC, EWS | 8% | 0.04 |

If a student belongs to several groups, the values are added. When a student meets a full internship, the student's
priority is compared with that of the weakest student holding a seat. The higher priority wins, **even if the AI rank is
lower**. If both are equal, the better AI rank wins. Once a target is met, its priority disappears.

The targets are calculated from the free seats in the current run and rounded to whole seats. In a run with 10 free
seats they are 3 first-time, 2 rural and 1 for each other group. In a run with a single free seat, every target rounds to
0, so the AI rank decides alone. Priority therefore has its main effect in large runs. This is another reason to
allocate all internships together.

If no suitable student from a group applies, the seat goes to the next suitable student. **Targets never leave a seat
empty.**

**The effect on stability.** The priority depends on who holds the seats at that moment, so a company's order can change
during the run. This means the mathematical proof for the standard algorithm does not fully apply here. This is a
deliberate exchange: a little less theoretical stability for a wider spread of opportunities.

### 8.4 Example

This is the example shown on the home page of the app. It is simplified and has three internships and four seats.

1. Ananya and Rahul propose to Nimbus (1 seat). Vikram and Meera propose to Kosh (1 seat). Fatima proposes to Arogya
   (2 seats).
2. Nimbus keeps Ananya, Kosh keeps Vikram, Arogya keeps Fatima. Rahul and Meera are free again.
3. Both propose to Arogya. One seat is left there, and Rahul gets it.
4. Meera has no internship left on her list. She stays pending and is considered whenever a seat becomes free.

### 8.5 Three ways to allocate

| Action | When it is useful |
|---|---|
| Allocate one student | Special cases, with full control |
| Gale–Shapley for one internship | One internship is urgent |
| Allocation for all internships | The normal case, and the fairest, because all preferences and policy targets are considered together |

Allocating one student by hand skips the minimum skill similarity and the policy targets, because the admin takes the
decision. Eligibility is always checked.

One run gives each student at most one seat. A student can get another one in a later run, or by hand, for an application
that is still pending.

## 9. Re-allocation

A seat becomes free in three situations:

```mermaid
flowchart LR
  A[Company rejects<br/>a candidate] --> F[Seat is free]
  B[Student declines<br/>an offer or seat] --> F
  C[Student accepts<br/>another offer] --> F
  F --> G[Gale–Shapley runs for<br/>this internship]
  G --> H{Suitable student<br/>waiting?}
  H -- yes --> I[Gets the seat<br/>immediately]
  H -- no --> J[Seat stays open and the<br/>admin sees it as released]
```

**Example from the demo:** Karan holds the only seat of *Risk & Compliance Intern* at Kosh FinServ. Meera (AI rank
0.780) and Priya (0.604) are waiting. When the company rejects Karan, Meera gets the seat in the same moment, and the
company sees her in its list.

**Why immediately?** If the admin had to notice each free seat, seats would stay empty for days.

**Why use the same algorithm again?** The same rules apply again: eligibility, minimum skill similarity and ranking.
There is no second, hidden way to get a seat. With only one free seat the policy targets round to 0 (section 8.3), so the
seat goes to the waiting student with the best AI rank.

**All or nothing.** Closing one application and giving the seat to the next student is one database transaction. If
anything fails, everything is undone. The database is also locked for other changes during this time, so two people
cannot get the same seat.

## 10. Fairness

| Where | What | Size |
|---|---|---|
| Match score | Points for first-time, rural, aspirational district, category | Up to 12 of 100 |
| AI rank score | Policy priority | 12% |
| Allocation | Priority while targets are not met | See section 8.3 |
| Company screens | Category, area and district are **not shown** | |

Policy priority is calculated from: first-time intern 35%, rural 25%, aspirational district 20% and the opportunity-gap
model 20%.

**Why support in several places?** In the two scores the support is small, so skills stay the most important part. In the
allocation it is strong, but limited: it works only until a target is met, and only for students who are eligible and
have the minimum skill similarity. Within these limits, a student with a lower AI rank can get the seat. That is the
intended effect of a target.

**Why hide the details from companies?** The scheme uses them to widen opportunity. A company needs to know skills and
qualifications, and showing the background could lead to unfair treatment in the interview.

**A point to be careful about:** the groups overlap, and the same background can count in more than one place. For real
use, the size of each effect should be decided by the people responsible for the scheme, and checked regularly.

## 11. Database

```mermaid
erDiagram
  users ||--o| seeker_profiles : "student has"
  users ||--o{ internships : "company posts"
  users ||--o{ applications : "student sends"
  internships ||--o{ applications : "receives"
  users {
    int id
    text role
    text email
    text password
  }
  seeker_profiles {
    int user_id
    text skills
    real gpa
    text preferred_mode
    text rural_urban
  }
  internships {
    int id
    int company_user_id
    text required_skills
    int seats
    text status
  }
  applications {
    int id
    int seeker_user_id
    int internship_id
    text status
    int student_preference_rank
    real ai_rank_score
    text allocation_batch
  }
```

The diagram shows the most important columns.

- **`seats`** is the number of seats still free. It goes down with an allocation and up when a seat is released.
- **Scores are saved with the application**, so it stays visible which values led to a decision.
- **`allocation_batch`** marks all allocations of the same run. This makes it possible to trace how a student got a seat.
- **`status` of an internship** is `active`, or `reapproval` when a seat was released. The admin sees this as
  "seat released".

## 12. Backend and security

| Risk | Protection |
|---|---|
| Stolen passwords | Only a secure hash is stored, never the password |
| Someone makes themselves admin | Admins cannot sign up. They are created with a command on the server |
| Opening another role's pages | Every address checks the role on the server |
| A company changing another company's candidates | Each action checks who owns the internship |
| Actions sent from other websites | Changes are accepted only as JSON, and the login cookie is restricted |
| Wrong or manipulated input | All fields are checked on the server, not only in the browser |
| SQL injection | Values are always passed separately from the SQL command |
| Two people taking the last seat | The database is locked during an allocation |

**Speed.** Scoring one new pair takes about 50 milliseconds, mostly for the sentence model. Results are kept in memory
and calculated again only when the profile or the internship changes. The sentence model is loaded when the app starts, so
the first user does not wait for it.

## 13. Web app

| Area | Pages |
|---|---|
| Public | Home page with an animated explanation of the allocation, log in, sign up |
| Student | Overview with the next step, ranked internships, applications and offers, profile |
| Company | Internships, candidates of each internship |
| Admin | Overview, internships with ranked applicants, model insights |

Some design decisions:

- **"Next step" box.** The student always sees the one thing to do now.
- **Same colours for the same status everywhere**, so the stage is recognised quickly.
- **Animations explain changes.** When a seat moves to another student, the screen shows it moving. People who prefer
  reduced motion in their system settings see fewer animations.
- **Works on phones**, because many students do not have a laptop.

The code is TypeScript, turned into normal JavaScript by the TypeScript compiler (`npm run build`). There is no additional
bundling tool, which keeps the setup small.

## 14. Results

Before the app was built in this form, four allocation methods were compared on the synthetic data:

| Method | Seats filled | Success label | First-time share | Rural share |
|---|---|---|---|---|
| Highest skill similarity | 105 | 53.3% | 77.1% | 40.0% |
| Fixed rules | 102 | 53.9% | 77.5% | 39.2% |
| ML ranking with policy | 101 | **57.4%** | 78.2% | 41.6% |
| ML ranking with modified Gale–Shapley | 103 | 48.5% | **87.4%** | **44.7%** |

For comparison, 65.7% of all students in the data were first-time interns and 33.7% were rural.

**What this shows:**

- Modified Gale–Shapley reached the most first-time and rural students.
- It did **not** have the highest success label. Following preferences and policy targets had a cost of about
  9 percentage points compared with the best method.
- In the same experiment, 15 seats were declined or failed the check, and re-allocation filled all 15 again.

**Why use Gale–Shapley when another method has more predicted successes?** The goal is a fair allocation that respects
what students want, not only the highest predicted success. A placement the student does not want has little value, even
with a high score. Someone with a different goal could reasonably choose the third method.

**Difference from the app.** The experiment ranked students with a separate learned ranking model (LightGBM LambdaRank),
which is also named on the *Model insights* page. The app uses the weighted AI rank score from section 6.4 instead,
because it is easy to explain and needs no ranking data from real use. So these numbers describe the method, not the
exact behaviour of the app.

## 15. Testing

17 automated tests run against a temporary database. They cover:

- the complete workflow, from posting to accepting one offer and releasing the others
- re-allocation after a rejection and after a declined offer, including the case with nobody waiting
- the rules: no admin sign-up, no access to other companies, no applying to full internships, no allocation of
  ineligible students
- input checks, preference order and log in

Run them with `.venv\Scripts\python -m pytest tests -q`.

The demo data is created through the same API as the real app. If a rule is broken, creating the demo fails too.

## 16. Limits and future work

| Limit | Possible improvement |
|---|---|
| The models are trained on synthetic data | Train again with real, anonymised results |
| Policy targets have no effect in very small runs | Count the seats already filled across the whole scheme, not only the current run |
| The weights were chosen by hand | Learn them from real outcomes, or decide them with the scheme's experts |
| The minimum CGPA lowers the match score but does not exclude anyone, and the AI rank score does not use it | Let each company choose if it is a strict rule |
| The skill map is small | Use a larger public skill list |
| Location compares only the text, not the distance | Use real distances |
| No email or SMS messages | Notify students about interviews and offers |
| Offers have no end date | Release a seat automatically after some days |
| SQLite and one server process | PostgreSQL and a production server for many users |
| Email addresses are not confirmed, and there is no password reset | Add both before real use |

The training data and training scripts are not part of this repository. The saved models and their results are.

## 17. Where to find things in the code

| Topic | File | Look for |
|---|---|---|
| All API addresses and workflow rules | `app.py` | `student_accept`, `company_reject`, `student_decline` |
| Skill synonyms and skill map | `matching.py` | `SKILL_SYNONYMS`, `SKILL_ONTOLOGY` |
| Skill and meaning similarity | `matching.py` | `skill_similarity_tfidf`, `embedding_similarity` |
| AI rank score | `matching.py` | `compute_research_match` |
| Match score out of 100 | `matching.py` | `_score_pair_uncached` |
| Preparing and saving an allocation | `matching.py` | `gale_shapley_matches_for_pending`, `allocate_candidate` |
| The matching algorithm | `research_engine/stable_matching.py` | `modified_gale_shapley` |
| Policy targets | `research_engine/policy_engine.py` | `PolicyConfig`, `unmet_quota_bonus` |
| Model features and prediction | `research_engine/ml_models.py` | `TARGET_CONFIGS`, `predict_probability` |
| Database tables | `db.py` | `create_tables` |
| Screens | `web/src/pages/` | one file for each area |
| Demo data | `tools/seed_demo.py` | `STUDENTS`, `INTERNSHIPS` |

**Suggested reading order for the code:** `tests/test_flow.py` (what the app does), then `app.py`, `matching.py` and
`research_engine/stable_matching.py`.

## 18. Glossary

| Word | Meaning |
|---|---|
| Allocation | Giving a seat to a student. The company still has to verify the student |
| Aspirational district | A district that the Indian government supports with priority because it is less developed |
| Cosine similarity | A number that says how similar two lists of numbers are |
| Embedding | A list of numbers that represents the meaning of a text |
| F1 | One number that combines precision and recall |
| Feature | One piece of information given to a model |
| Gale–Shapley | An algorithm that matches two groups using the preferences of both |
| Label | The answer a model learns to predict |
| Opportunity gap | How much less access to opportunities a student probably had |
| Precision | Share of the predicted "yes" answers that are right |
| Recall | Share of the real "yes" answers that were found |
| ROC AUC | How well a model puts "yes" cases above "no" cases. 0.5 is guessing, 1.0 is perfect |
| SHAP | A method that shows how much each feature influenced a prediction |
| Synthetic data | Data created by a program, not collected from real people |
| TF-IDF | A way to turn text into numbers, with more weight for rare words |
| Transaction | Several database changes that either all happen or none do |
