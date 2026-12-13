# Form validation regression checks

Run `bash tests/run.sh workflows` for the HTTP and database assertions. Run `node --import tsx tests/ten-million.ts` for the independent paise calculations and date boundaries. Use a disposable seeded database for browser checks and sign in as Admin.

Repeat at 360 × 820 with mobile emulation and 1366 × 820 with desktop rendering. Verify that the document does not scroll horizontally on each open form.

| Form | Procedure | Expected |
| --- | --- | --- |
| Fees → Easy 4-Step Setup → Class Tuition | Clear a monthly fee, type `--` and press Save All Class Fees | The affected class is named. No confirmation, write or step change occurs. |
| Class Tuition | Correct the fee to 525.50 and set due day to 29. Press Save. | A whole day from 1 to 28 is requested. No class in the batch changes. |
| Schedule Exam | Set Max to 1 and Pass to 2 | Pass fails browser validity. |
| Academics → Classroom | Check Capacity with the boundary set below | Upper bound 5000 |
| Library → Add Book | Check total copies with the boundary set below | Upper bound 5000 |
| Transport → Add Bus Route | Check monthly fee with the boundary set below | Upper bound 50000 |
| Schedule Exam | Check Max with the boundary set below | Upper bound 1000 |
| Profiles | Navigate from page 1 to page 59. Search for the final admission number. | 701 students in the fixture, 697–701 on the last page, matching pupil still visible after search. |

For each bounded field use `--`, blank, −2, 0 and upper bound + 1. Browser validity must fail. Then enter the upper bound and 1 separately. Both must pass.
