# Demo guide

This guide shows the complete PMIS workflow in about 10 minutes, using ready-made accounts.
The same workflow is in the [demo video](docs/pmis-demo-small.mp4) (5 minutes, no sound).

## Before you start

1. Run `setup.bat` once (see the [README](README.md#run-it-on-windows)).
2. Double-click `start-demo.bat`. The browser opens http://localhost:5070 by itself.

To log out, use the arrow icon next to your name at the bottom left.

## Demo logins

**The password of every account is `demo1234`.**

| Role | Email | What to look at |
|---|---|---|
| Admin | `admin@pmis.demo` | All applications, ranking, allocation, model insights |
| Company | `nimbus@pmis.demo` | Nimbus Analytics, candidates at several stages |
| Company | `sahyadri@pmis.demo` | Sahyadri Manufacturing |
| Company | `arogya@pmis.demo` | Arogya HealthTech |
| Company | `kosh@pmis.demo` | Kosh FinServ |
| Company | `vidya@pmis.demo` | Vidya EdTech |
| Student | `asha@pmis.demo` | **Has two final offers** and can accept only one |
| Student | `ananya@pmis.demo` | Has applied and is waiting for the admin |
| Student | `rahul@pmis.demo`, `arjun@pmis.demo` | Already accepted an offer |
| Student | `fatima@pmis.demo`, `vikram@pmis.demo`, `karan@pmis.demo` | Have an interview scheduled |
| Student | `sneha@pmis.demo`, `priya@pmis.demo` | Verified by the company, waiting for the offer |
| Student | `meera@pmis.demo`, `rohit@pmis.demo` | Allocated a seat |
| Student | `imran@pmis.demo`, `divya@pmis.demo`, `neha@pmis.demo` | Waiting for the admin |
| Student | `sanjay@pmis.demo` | **Not eligible** (employed full-time) |

All people and companies are made up. The accounts exist only in the demo database on your own computer.

## The complete workflow

### 1. Company posts an internship

Log in as `nimbus@pmis.demo` and click **Post internship**. Enter:

| Field | Value |
|---|---|
| Role title | AI Engineer Intern |
| Required skills | python, machine learning, sql, pandas |
| Sector, mode | IT, Hybrid |
| Location | Pune, Maharashtra |
| Seats | **1** |
| Min CGPA | 7 |
| Stipend | 12000 |

Click **Publish opening**, then log out.

### 2. Students apply

1. Click **Get started**, choose **I'm a student** and create `riya@pmis.demo` with the password `demo1234`.
2. Fill in the profile. Name: Riya Deshmukh, phone: 98765 43210, age: 22, 10th: 86, 12th: 81, CGPA: 8.6, branch: CSE,
   any college, skills: `python, machine learning, sql, pandas`, mode: Hybrid, location: Pune, category: OBC, area: Rural.
   Click **Save and see matches**.
3. Internships are now ranked for Riya. Open **Score breakdown** on *AI Engineer Intern* to see why it is first.
4. Apply to **AI Engineer Intern**, then to **Data Visualisation Intern**.
5. Open **Applications**. The preference order here is used in the matching. Log out.
6. Log in as `ananya@pmis.demo`, open **Internships**, apply to **AI Engineer Intern** too, and log out.
   Two students now want one seat.

### 3. Admin allocates the seats

1. Log in as `admin@pmis.demo`, open **Internships** and click **AI Engineer Intern**.
2. Riya and Ananya are ranked. **Why this rank** explains the order.
3. Click **Allocate with Gale–Shapley**, then **Allocate seats**. Riya gets the seat and Ananya stays next in line.
4. On **Overview**, **Run allocation for all** does the same for every internship at once. Log out.

### 4. Company interviews and sends the offer

Log in as `nimbus@pmis.demo` and open **AI Engineer Intern**. For Riya:

1. **Schedule interview**: choose a date and add a note.
2. **Verify**, after the interview.
3. **Send final offer**. Log out.

### 5. Student accepts one offer

Log in as `riya@pmis.demo`, click **Review offers**, then **Accept**. Her other application closes automatically,
because a student may hold several allocations but can accept only one offer.

### 6. A free seat goes to the next student

**When a company rejects a candidate**

1. Log in as `kosh@pmis.demo` and open **Risk & Compliance Intern**. Karan holds the only seat, and two students are
   waiting.
2. Click **Reject**, enter a reason and confirm. The seat moves to **Meera**, the next ranked student, straight away.
3. **Closed** shows Karan's application. Log out.

**When a student declines**

1. Log in as `asha@pmis.demo`, who has two final offers, and click **Review offers**.
2. **Decline** *Health Data Intern* and log out.
3. Log in as `arogya@pmis.demo` and open **Health Data Intern**. **Fatima** now has the seat.

Accepting an offer has the same effect: the student's other seats go to the next students.

### 7. Admin checks the result

Log in as `admin@pmis.demo`. **Overview** shows the new numbers, and **Model insights** compares the ML models.

## Rules worth trying

| Try this | What happens |
|---|---|
| Log in as `sanjay@pmis.demo` | The app explains why he is not eligible, and the admin cannot allocate him |
| Log in as `rahul@pmis.demo` and try to apply | Not possible, because he already accepted an offer |
| Sign up as an admin | Not possible, only students and companies can sign up |

## Start the demo again from the beginning

Close the app window, then run this in the project folder:

```
.venv\Scripts\python tools\seed_demo.py --fresh
```
