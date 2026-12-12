package com.spadaval.lor.lab

// Written by scripts/lab/demo-fixture.mjs from the demo set (seeds/demo/) at 2026-11-17T15:00, the moment
// the dashboard's design tools open on. Don't edit by hand: load the demo set and run the script.
// The weather is pinned there (the test server's is a live call), and the ids are renumbered.

/** LoR's replies on the demo day, as the server sends them. */
object DemoDay {
    const val AT = "2026-11-17T15:00"

    /** `GET /device/home`. */
    val home = """
{
  "now": "2026-11-17T20:00:00.000Z",
  "timezone": "America/New_York",
  "focus": {
    "counted": 10980,
    "goals": [
      {
        "id": "00000000-0000-7000-8000-000000000001",
        "title": "Ship the Field Guide app",
        "hours": 18.716666666666665,
        "target": 15,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 18.716666666666665
            }
          ],
          "total_hours": 18.716666666666665,
          "last_progress": {
            "what": "Time",
            "on": "Public beta",
            "on_id": "00000000-0000-7000-8000-000000000002",
            "at": "2026-11-17T18:58:00.000Z"
          },
          "contributors": [
            {
              "id": "00000000-0000-7000-8000-000000000003",
              "title": "Offline maps",
              "type": "project",
              "hours": 10.583333333333334,
              "week_hours": 10.583333333333334
            },
            {
              "id": "00000000-0000-7000-8000-000000000002",
              "title": "Public beta",
              "type": "project",
              "hours": 5.466666666666666,
              "week_hours": 5.466666666666666
            }
          ],
          "other_hours": 2.6666666666666643,
          "next_action": {
            "text": "Reply to the App Store review notes",
            "task_id": "00000000-0000-7000-8000-000000000004",
            "project_id": "00000000-0000-7000-8000-000000000002",
            "project": "Public beta"
          },
          "completed": [],
          "sessions": [
            {
              "block_id": "00000000-0000-7000-8000-000000000005",
              "intent_id": "00000000-0000-7000-8000-000000000002",
              "intent": "Public beta",
              "note": null,
              "start": "2026-11-17T18:40:00.000Z",
              "end": "2026-11-17T18:58:00.000Z",
              "date": "2026-11-17",
              "href": "/?view=time&date=2026-11-17&block=00000000-0000-7000-8000-000000000005",
              "when": "17 Nov 13:40–13:58"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000006",
              "intent_id": "00000000-0000-7000-8000-000000000003",
              "intent": "Offline maps",
              "note": null,
              "start": "2026-11-17T15:15:00.000Z",
              "end": "2026-11-17T17:05:00.000Z",
              "date": "2026-11-17",
              "href": "/?view=time&date=2026-11-17&block=00000000-0000-7000-8000-000000000006",
              "when": "17 Nov 10:15–12:05"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000007",
              "intent_id": "00000000-0000-7000-8000-000000000008",
              "intent": "Draft the offline maps spec",
              "note": null,
              "start": "2026-11-17T12:00:00.000Z",
              "end": "2026-11-17T12:35:00.000Z",
              "date": "2026-11-17",
              "href": "/?view=time&date=2026-11-17&block=00000000-0000-7000-8000-000000000007",
              "when": "17 Nov 07:00–07:35"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000009",
              "intent_id": "00000000-0000-7000-8000-000000000002",
              "intent": "Public beta",
              "note": null,
              "start": "2026-11-16T18:30:00.000Z",
              "end": "2026-11-16T21:10:00.000Z",
              "date": "2026-11-16",
              "href": "/?view=time&date=2026-11-16&block=00000000-0000-7000-8000-000000000009",
              "when": "16 Nov 13:30–16:10"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000010",
              "intent_id": "00000000-0000-7000-8000-000000000003",
              "intent": "Offline maps",
              "note": null,
              "start": "2026-11-16T14:50:00.000Z",
              "end": "2026-11-16T17:30:00.000Z",
              "date": "2026-11-16",
              "href": "/?view=time&date=2026-11-16&block=00000000-0000-7000-8000-000000000010",
              "when": "16 Nov 09:50–12:30"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000011",
              "intent_id": "00000000-0000-7000-8000-000000000003",
              "intent": "Offline maps",
              "note": null,
              "start": "2026-11-15T15:00:00.000Z",
              "end": "2026-11-15T18:00:00.000Z",
              "date": "2026-11-15",
              "href": "/?view=time&date=2026-11-15&block=00000000-0000-7000-8000-000000000011",
              "when": "15 Nov 10:00–13:00"
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000012",
        "title": "Run a half marathon in March",
        "hours": 2.833333333333333,
        "target": 5,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 2.833333333333333
            }
          ],
          "total_hours": 2.833333333333333,
          "last_progress": {
            "what": "Done",
            "on": "Buy new running shoes",
            "on_id": "00000000-0000-7000-8000-000000000013",
            "at": "2026-11-17T13:40:00.000Z"
          },
          "contributors": [],
          "other_hours": 2.833333333333333,
          "next_action": {
            "text": "Plan the long run route for Sunday",
            "task_id": "00000000-0000-7000-8000-000000000014",
            "project_id": "00000000-0000-7000-8000-000000000015",
            "project": "Training block two"
          },
          "completed": [
            {
              "id": "00000000-0000-7000-8000-000000000013",
              "title": "Buy new running shoes",
              "at": "2026-11-17T13:40:00.000Z"
            }
          ],
          "sessions": [
            {
              "block_id": "00000000-0000-7000-8000-000000000016",
              "intent_id": "00000000-0000-7000-8000-000000000017",
              "intent": "Run",
              "note": null,
              "start": "2026-11-16T23:00:00.000Z",
              "end": "2026-11-16T23:55:00.000Z",
              "date": "2026-11-16",
              "href": "/?view=time&date=2026-11-16&block=00000000-0000-7000-8000-000000000016",
              "when": "16 Nov 18:00–18:55"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000018",
              "intent_id": "00000000-0000-7000-8000-000000000017",
              "intent": "Run",
              "note": null,
              "start": "2026-11-14T12:00:00.000Z",
              "end": "2026-11-14T12:50:00.000Z",
              "date": "2026-11-14",
              "href": "/?view=time&date=2026-11-14&block=00000000-0000-7000-8000-000000000018",
              "when": "14 Nov 07:00–07:50"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000019",
              "intent_id": "00000000-0000-7000-8000-000000000017",
              "intent": "Run",
              "note": null,
              "start": "2026-11-12T12:00:00.000Z",
              "end": "2026-11-12T13:05:00.000Z",
              "date": "2026-11-12",
              "href": "/?view=time&date=2026-11-12&block=00000000-0000-7000-8000-000000000019",
              "when": "12 Nov 07:00–08:05"
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000020",
        "title": "Hold a conversation in Portuguese",
        "hours": 1.4999999999999998,
        "target": 3,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 1.4999999999999998
            }
          ],
          "total_hours": 1.4999999999999998,
          "last_progress": {
            "what": "Time",
            "on": "Portuguese lesson",
            "on_id": "00000000-0000-7000-8000-000000000021",
            "at": "2026-11-17T12:55:00.000Z"
          },
          "contributors": [],
          "other_hours": 1.4999999999999998,
          "next_action": {
            "text": "Book flights to Lisbon",
            "task_id": "00000000-0000-7000-8000-000000000022",
            "project_id": "00000000-0000-7000-8000-000000000023",
            "project": "Lisbon trip in April"
          },
          "completed": [],
          "sessions": [
            {
              "block_id": "00000000-0000-7000-8000-000000000024",
              "intent_id": "00000000-0000-7000-8000-000000000021",
              "intent": "Portuguese lesson",
              "note": null,
              "start": "2026-11-17T12:35:00.000Z",
              "end": "2026-11-17T12:55:00.000Z",
              "date": "2026-11-17",
              "href": "/?view=time&date=2026-11-17&block=00000000-0000-7000-8000-000000000024",
              "when": "17 Nov 07:35–07:55"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000025",
              "intent_id": "00000000-0000-7000-8000-000000000021",
              "intent": "Portuguese lesson",
              "note": null,
              "start": "2026-11-17T01:00:00.000Z",
              "end": "2026-11-17T01:30:00.000Z",
              "date": "2026-11-16",
              "href": "/?view=time&date=2026-11-16&block=00000000-0000-7000-8000-000000000025",
              "when": "16 Nov 20:00–20:30"
            },
            {
              "block_id": "00000000-0000-7000-8000-000000000026",
              "intent_id": "00000000-0000-7000-8000-000000000021",
              "intent": "Portuguese lesson",
              "note": null,
              "start": "2026-11-15T01:00:00.000Z",
              "end": "2026-11-15T01:40:00.000Z",
              "date": "2026-11-14",
              "href": "/?view=time&date=2026-11-14&block=00000000-0000-7000-8000-000000000026",
              "when": "14 Nov 20:00–20:40"
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000027",
        "title": "Build the cabin bookshelf",
        "hours": 1.3333333333333333,
        "target": 2,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 1.3333333333333333
            }
          ],
          "total_hours": 1.3333333333333333,
          "last_progress": {
            "what": "Time",
            "on": "Walnut bookshelf",
            "on_id": "00000000-0000-7000-8000-000000000028",
            "at": "2026-11-15T22:20:00.000Z"
          },
          "contributors": [
            {
              "id": "00000000-0000-7000-8000-000000000028",
              "title": "Walnut bookshelf",
              "type": "project",
              "hours": 1.3333333333333333,
              "week_hours": 1.3333333333333333
            }
          ],
          "other_hours": 0,
          "next_action": {
            "text": "Cut the walnut boards to length",
            "task_id": "00000000-0000-7000-8000-000000000029",
            "project_id": "00000000-0000-7000-8000-000000000028",
            "project": "Walnut bookshelf"
          },
          "completed": [
            {
              "id": "00000000-0000-7000-8000-000000000030",
              "title": "Sketch the joinery for the corners",
              "at": "2026-11-11T21:00:00.000Z"
            }
          ],
          "sessions": [
            {
              "block_id": "00000000-0000-7000-8000-000000000031",
              "intent_id": "00000000-0000-7000-8000-000000000028",
              "intent": "Walnut bookshelf",
              "note": null,
              "start": "2026-11-15T21:00:00.000Z",
              "end": "2026-11-15T22:20:00.000Z",
              "date": "2026-11-15",
              "href": "/?view=time&date=2026-11-15&block=00000000-0000-7000-8000-000000000031",
              "when": "15 Nov 16:00–17:20"
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000032",
        "title": "Be a good friend",
        "hours": 0,
        "target": null,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 0
            }
          ],
          "total_hours": 0,
          "last_progress": null,
          "contributors": [],
          "other_hours": 0,
          "next_action": {
            "text": "Organise Sam's birthday dinner",
            "task_id": "00000000-0000-7000-8000-000000000033",
            "project_id": null,
            "project": null
          },
          "completed": [],
          "sessions": []
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000034",
        "title": "Get the finances in order",
        "hours": 0,
        "target": null,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 0
            }
          ],
          "total_hours": 0,
          "last_progress": {
            "what": "Done",
            "on": "Check the credit card statement",
            "on_id": "00000000-0000-7000-8000-000000000035",
            "at": "2026-11-17T14:15:00.000Z"
          },
          "contributors": [],
          "other_hours": 0,
          "next_action": {
            "text": "Gather 1099s and receipts",
            "task_id": "00000000-0000-7000-8000-000000000036",
            "project_id": "00000000-0000-7000-8000-000000000037",
            "project": "2026 taxes"
          },
          "completed": [
            {
              "id": "00000000-0000-7000-8000-000000000035",
              "title": "Check the credit card statement",
              "at": "2026-11-17T14:15:00.000Z"
            }
          ],
          "sessions": []
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000038",
        "title": "Keep the house running",
        "hours": 0,
        "target": null,
        "history": {
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "hours": 0
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "hours": 0
            }
          ],
          "total_hours": 0,
          "last_progress": {
            "what": "Done",
            "on": "Call the landlord about the heating",
            "on_id": "00000000-0000-7000-8000-000000000039",
            "at": "2026-11-17T15:05:00.000Z"
          },
          "contributors": [],
          "other_hours": 0,
          "next_action": {
            "text": "Choose the kitchen paint colour",
            "task_id": "00000000-0000-7000-8000-000000000040",
            "project_id": "00000000-0000-7000-8000-000000000041",
            "project": "Repaint the kitchen"
          },
          "completed": [
            {
              "id": "00000000-0000-7000-8000-000000000039",
              "title": "Call the landlord about the heating",
              "at": "2026-11-17T15:05:00.000Z"
            },
            {
              "id": "00000000-0000-7000-8000-000000000042",
              "title": "Take the recycling out",
              "at": "2026-11-17T12:20:00.000Z"
            }
          ],
          "sessions": []
        }
      }
    ],
    "habits": [
      {
        "id": "00000000-0000-7000-8000-000000000043",
        "title": "Call someone you miss",
        "logged": 0,
        "today": 0,
        "evidence": "1 call this week · Mum 21m Fri",
        "cadence": "1 per week",
        "history": {
          "frequency": 1,
          "horizon": "week",
          "evidence": "calls",
          "progress": {
            "done": 0,
            "of": 1,
            "label": "0 of 1 in the last 7 days"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": "1 call"
            },
            {
              "date": "2026-11-14",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 0,
              "done": 0,
              "of": 1
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000021",
        "title": "Portuguese lesson",
        "logged": 4,
        "today": 0,
        "evidence": null,
        "cadence": "1 per day",
        "history": {
          "frequency": 1,
          "horizon": "day",
          "evidence": null,
          "progress": {
            "done": 0,
            "of": 1,
            "label": "0 of 1 today"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 4,
              "done": 4,
              "of": 7
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000044",
        "title": "Review the budget",
        "logged": 0,
        "today": 0,
        "evidence": null,
        "cadence": "1 per week",
        "history": {
          "frequency": 1,
          "horizon": "week",
          "evidence": null,
          "progress": {
            "done": 0,
            "of": 1,
            "label": "0 of 1 in the last 7 days"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 1
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 0,
              "done": 0,
              "of": 1
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000017",
        "title": "Run",
        "logged": 3,
        "today": 0,
        "evidence": "No data yet",
        "cadence": "3 per week",
        "history": {
          "frequency": 3,
          "horizon": "week",
          "evidence": "movement",
          "progress": {
            "done": 3,
            "of": 3,
            "label": "3 of 3 in the last 7 days"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 3
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 3
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 3
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 3,
              "done": 3,
              "of": 3
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000045",
        "title": "Stretch",
        "logged": 5,
        "today": 0,
        "evidence": null,
        "cadence": "1 per day",
        "history": {
          "frequency": 1,
          "horizon": "day",
          "evidence": null,
          "progress": {
            "done": 0,
            "of": 1,
            "label": "0 of 1 today"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 5,
              "done": 5,
              "of": 7
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000046",
        "title": "Ten-minute tidy",
        "logged": 2,
        "today": 0,
        "evidence": null,
        "cadence": "1 per day",
        "history": {
          "frequency": 1,
          "horizon": "day",
          "evidence": null,
          "progress": {
            "done": 0,
            "of": 1,
            "label": "0 of 1 today"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 7
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 2,
              "done": 2,
              "of": 7
            }
          ]
        }
      },
      {
        "id": "00000000-0000-7000-8000-000000000047",
        "title": "Two hours of deep work",
        "logged": 4,
        "today": 0,
        "evidence": null,
        "cadence": "5 per week",
        "history": {
          "frequency": 5,
          "horizon": "week",
          "evidence": null,
          "progress": {
            "done": 4,
            "of": 5,
            "label": "4 of 5 in the last 7 days"
          },
          "days": [
            {
              "date": "2026-10-21",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-22",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-23",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-24",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-25",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-26",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-27",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-28",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-29",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-30",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-10-31",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-01",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-02",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-03",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-04",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-05",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-06",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-07",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-08",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-09",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-10",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-11",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-12",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-13",
              "logged": 0,
              "sensed": null
            },
            {
              "date": "2026-11-14",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-15",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-16",
              "logged": 1,
              "sensed": null
            },
            {
              "date": "2026-11-17",
              "logged": 0,
              "sensed": null
            }
          ],
          "weeks": [
            {
              "from": "2026-10-21",
              "to": "2026-10-27",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 5
            },
            {
              "from": "2026-10-28",
              "to": "2026-11-03",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 5
            },
            {
              "from": "2026-11-04",
              "to": "2026-11-10",
              "current": false,
              "logged": 0,
              "done": 0,
              "of": 5
            },
            {
              "from": "2026-11-11",
              "to": "2026-11-17",
              "current": true,
              "logged": 4,
              "done": 4,
              "of": 5
            }
          ]
        }
      }
    ],
    "recent": [
      {
        "id": "00000000-0000-7000-8000-000000000005",
        "title": "Public beta",
        "intent": "00000000-0000-7000-8000-000000000002",
        "note": null,
        "start": "2026-11-17T18:40:00.000Z",
        "end": "2026-11-17T18:58:00.000Z"
      },
      {
        "id": "00000000-0000-7000-8000-000000000006",
        "title": "Offline maps",
        "intent": "00000000-0000-7000-8000-000000000003",
        "note": null,
        "start": "2026-11-17T15:15:00.000Z",
        "end": "2026-11-17T17:05:00.000Z"
      },
      {
        "id": "00000000-0000-7000-8000-000000000024",
        "title": "Portuguese lesson",
        "intent": "00000000-0000-7000-8000-000000000021",
        "note": null,
        "start": "2026-11-17T12:35:00.000Z",
        "end": "2026-11-17T12:55:00.000Z"
      },
      {
        "id": "00000000-0000-7000-8000-000000000007",
        "title": "Draft the offline maps spec",
        "intent": "00000000-0000-7000-8000-000000000008",
        "note": null,
        "start": "2026-11-17T12:00:00.000Z",
        "end": "2026-11-17T12:35:00.000Z"
      }
    ],
    "suggestion": {
      "stretch": {
        "t_start": "2026-11-17T20:00:00.000Z",
        "t_end": "2026-11-17T21:30:00.000Z",
        "minutes": 90,
        "starts_now": true
      },
      "pick": {
        "intent_id": "00000000-0000-7000-8000-000000000048",
        "task_id": "00000000-0000-7000-8000-000000000048",
        "title": "Fix the crash on rotate in the map view",
        "kind": "task",
        "project": {
          "id": "00000000-0000-7000-8000-000000000002",
          "title": "Public beta"
        },
        "length": null,
        "fits": null,
        "reason": "Overdue since Sun 15 Nov. You're at Studio."
      },
      "alternative": {
        "intent_id": "00000000-0000-7000-8000-000000000008",
        "task_id": "00000000-0000-7000-8000-000000000008",
        "title": "Draft the offline maps spec",
        "kind": "task",
        "project": {
          "id": "00000000-0000-7000-8000-000000000003",
          "title": "Offline maps"
        },
        "length": null,
        "fits": null,
        "reason": "Due tomorrow. You're at Studio."
      },
      "rest": null,
      "note": null
    },
    "context": null
  },
  "one": {
    "kicker": "From this morning's brief",
    "text": "Finish the offline maps spec before the 14:00 design review.",
    "why": "Lena is waiting on the icon sizes, and the App Store review notes need your answers."
  },
  "brief": "Finish the offline maps spec before the 14:00 design review. Lena is waiting on the icon sizes, and the App Store review notes need your answers.",
  "needs_you": [
    {
      "id": "00000000-0000-7000-8000-000000000033",
      "title": "Organise Sam's birthday dinner",
      "note": "Sam's birthday is Friday and the table for eight isn't booked yet.",
      "flagged_at": "2026-11-16T23:30:00.000Z",
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000049",
      "title": "Find a physio for the left knee",
      "note": "Two physios near the studio take your insurance; pick one and I'll book.",
      "flagged_at": "2026-11-17T12:55:00.000Z",
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000004",
      "title": "Reply to the App Store review notes",
      "note": "Apple asked two questions about location use; your answers are in the draft.",
      "flagged_at": "2026-11-17T13:10:00.000Z",
      "google": false
    }
  ],
  "day": {
    "wake_start": "2026-11-17T13:00:00.000Z",
    "wake_end": "2026-11-18T03:00:00.000Z",
    "remaining_s": 25200,
    "remaining_fraction": 0.5,
    "running": null,
    "events": [
      {
        "title": "Dentist",
        "start": "2026-11-17T21:30:00.000Z",
        "end": "2026-11-17T22:15:00.000Z"
      },
      {
        "title": "Portuguese with Inês",
        "start": "2026-11-17T23:00:00.000Z",
        "end": "2026-11-17T23:45:00.000Z"
      },
      {
        "title": "Focus time",
        "start": "2026-11-18T00:30:00.000Z",
        "end": "2026-11-18T02:00:00.000Z"
      }
    ]
  },
  "agent_queue": [
    {
      "id": "00000000-0000-7000-8000-000000000050",
      "title": "Benchmark tile cache sizes",
      "queued_at": "2026-11-17T12:40:00.000Z",
      "thread": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000014",
      "title": "Plan the long run route for Sunday",
      "queued_at": "2026-11-17T12:45:00.000Z",
      "thread": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000051",
      "title": "Back up the laptop",
      "queued_at": "2026-11-17T12:50:00.000Z",
      "thread": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000052",
      "title": "Cancel the unused streaming subscription",
      "queued_at": null,
      "thread": "demo-thread-subs"
    },
    {
      "id": "00000000-0000-7000-8000-000000000053",
      "title": "Pick a vector tile provider",
      "queued_at": null,
      "thread": "demo-thread-tiles"
    },
    {
      "id": "00000000-0000-7000-8000-000000000054",
      "title": "Find an apartment in Alfama for six nights",
      "queued_at": null,
      "thread": null
    }
  ],
  "weather": {
    "temp_c": 11.6,
    "condition": "Partly cloudy",
    "is_day": true,
    "observed_at": "2026-11-17T19:45:00.000Z"
  }
}
"""

    /** `GET /device/tasks`. */
    val tasks = """
{
  "now": "2026-11-17T20:00:00.000Z",
  "timezone": "America/New_York",
  "today": "2026-11-17",
  "open": 33,
  "tasks": [
    {
      "id": "00000000-0000-7000-8000-000000000055",
      "title": "Fix the dripping bathroom tap",
      "due": "2026-11-13",
      "overdue": true,
      "waiting_on": null,
      "parent": "Keep the house running",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000056",
      "title": "Move the emergency fund to the high-yield account",
      "due": "2026-11-14",
      "overdue": true,
      "waiting_on": null,
      "parent": "Get the finances in order",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000048",
      "title": "Fix the crash on rotate in the map view",
      "due": "2026-11-15",
      "overdue": true,
      "waiting_on": null,
      "parent": "Public beta",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000057",
      "title": "Finish unit 8 of the course",
      "due": "2026-11-16",
      "overdue": true,
      "waiting_on": null,
      "parent": "Hold a conversation in Portuguese",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000058",
      "title": "Renew the parking permit",
      "due": "2026-11-16",
      "overdue": true,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000059",
      "title": "Return the library books",
      "due": "2026-11-17",
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000060",
      "title": "Write release notes for beta 0.4",
      "due": "2026-11-17",
      "overdue": false,
      "waiting_on": null,
      "parent": "Public beta",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000008",
      "title": "Draft the offline maps spec",
      "due": "2026-11-18",
      "overdue": false,
      "waiting_on": null,
      "parent": "Offline maps",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000061",
      "title": "Pick up dry cleaning",
      "due": "2026-11-18",
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000062",
      "title": "Book a sports massage",
      "due": "2026-11-19",
      "overdue": false,
      "waiting_on": null,
      "parent": "Run a half marathon in March",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000063",
      "title": "Buy a birthday card for Sam",
      "due": "2026-11-19",
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000050",
      "title": "Benchmark tile cache sizes",
      "due": "2026-11-20",
      "overdue": false,
      "waiting_on": null,
      "parent": "Offline maps",
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000033",
      "title": "Organise Sam's birthday dinner",
      "due": "2026-11-20",
      "overdue": false,
      "waiting_on": null,
      "parent": "Be a good friend",
      "flagged": true,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000014",
      "title": "Plan the long run route for Sunday",
      "due": "2026-11-21",
      "overdue": false,
      "waiting_on": null,
      "parent": "Training block two",
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000064",
      "title": "Invite twenty beta testers",
      "due": "2026-11-22",
      "overdue": false,
      "waiting_on": null,
      "parent": "Public beta",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000040",
      "title": "Choose the kitchen paint colour",
      "due": "2026-11-23",
      "overdue": false,
      "waiting_on": null,
      "parent": "Repaint the kitchen",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000022",
      "title": "Book flights to Lisbon",
      "due": "2026-11-26",
      "overdue": false,
      "waiting_on": null,
      "parent": "Lisbon trip in April",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000065",
      "title": "Renew the developer account",
      "due": "2026-11-29",
      "overdue": false,
      "waiting_on": null,
      "parent": "Ship the Field Guide app",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000036",
      "title": "Gather 1099s and receipts",
      "due": "2026-12-07",
      "overdue": false,
      "waiting_on": null,
      "parent": "2026 taxes",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000066",
      "title": "Ask Inês for a weekly conversation slot",
      "due": null,
      "overdue": false,
      "waiting_on": "Inês Carvalho",
      "parent": "Hold a conversation in Portuguese",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000051",
      "title": "Back up the laptop",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000052",
      "title": "Cancel the unused streaming subscription",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Get the finances in order",
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000029",
      "title": "Cut the walnut boards to length",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Walnut bookshelf",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000049",
      "title": "Find a physio for the left knee",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Run a half marathon in March",
      "flagged": true,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000054",
      "title": "Find an apartment in Alfama for six nights",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Lisbon trip in April",
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000067",
      "title": "Look into a standing desk",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000053",
      "title": "Pick a vector tile provider",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Offline maps",
      "flagged": false,
      "agent": true,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000068",
      "title": "Read the essay Daniel sent",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": null,
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000069",
      "title": "Replace the hallway bulb",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Keep the house running",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000004",
      "title": "Reply to the App Store review notes",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Public beta",
      "flagged": true,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000070",
      "title": "Send Lena the icon sizes",
      "due": null,
      "overdue": false,
      "waiting_on": "Lena Brandt",
      "parent": "Ship the Field Guide app",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000071",
      "title": "Send Noor the photos from the hike",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Be a good friend",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000072",
      "title": "Waiting on the accountant's engagement letter",
      "due": null,
      "overdue": false,
      "waiting_on": "Northwind Accounting",
      "parent": "2026 taxes",
      "flagged": false,
      "agent": false,
      "google": false
    }
  ],
  "done_today": [
    {
      "id": "00000000-0000-7000-8000-000000000013",
      "title": "Buy new running shoes",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Training block two",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000039",
      "title": "Call the landlord about the heating",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Keep the house running",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000035",
      "title": "Check the credit card statement",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Get the finances in order",
      "flagged": false,
      "agent": false,
      "google": false
    },
    {
      "id": "00000000-0000-7000-8000-000000000042",
      "title": "Take the recycling out",
      "due": null,
      "overdue": false,
      "waiting_on": null,
      "parent": "Keep the house running",
      "flagged": false,
      "agent": false,
      "google": false
    }
  ]
}
"""

    /** `GET /device/people`. */
    val people = """
{
  "today": "2026-11-17",
  "overdue": [
    {
      "id": "00000000-0000-7000-8000-000000000073",
      "name": "Marcus Bell",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 60,
      "keep_in_touch_days": 60,
      "birthday_in": null,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000074",
      "name": "Aisha Mensah",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 45,
      "keep_in_touch_days": 45,
      "birthday_in": null,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000075",
      "name": "Rosa Delgado",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 30,
      "keep_in_touch_days": 30,
      "birthday_in": null,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000076",
      "name": "Sam Whitfield",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 21,
      "keep_in_touch_days": 21,
      "birthday_in": 3,
      "turning": 34
    },
    {
      "id": "00000000-0000-7000-8000-000000000077",
      "name": "Grandpa Joe",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 14,
      "keep_in_touch_days": 14,
      "birthday_in": 41,
      "turning": 82
    },
    {
      "id": "00000000-0000-7000-8000-000000000078",
      "name": "Inês Carvalho",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 14,
      "keep_in_touch_days": 14,
      "birthday_in": null,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000079",
      "name": "Noor Haddad",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 10,
      "keep_in_touch_days": 10,
      "birthday_in": null,
      "turning": null
    }
  ],
  "birthdays": [
    {
      "id": "00000000-0000-7000-8000-000000000076",
      "name": "Sam Whitfield",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": 21,
      "keep_in_touch_days": 21,
      "birthday_in": 3,
      "turning": 34
    },
    {
      "id": "00000000-0000-7000-8000-000000000080",
      "name": "Theo Lindqvist",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": null,
      "keep_in_touch_days": null,
      "birthday_in": 12,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000081",
      "name": "Clara Novak",
      "kind": "person",
      "last_at": null,
      "last_via": null,
      "overdue_by": null,
      "keep_in_touch_days": null,
      "birthday_in": 18,
      "turning": null
    },
    {
      "id": "00000000-0000-7000-8000-000000000082",
      "name": "Priya Raman",
      "kind": "person",
      "last_at": "2026-11-17T18:30:00.000Z",
      "last_via": "meeting",
      "overdue_by": -30,
      "keep_in_touch_days": 30,
      "birthday_in": 26,
      "turning": 37
    }
  ]
}
"""

    /** `GET /device/home` with the demo's timer running: its `day.running` and `focus.context`. */
    val running = """
{
  "running": {
    "title": "Draft the offline maps spec",
    "note": null,
    "intent_id": "00000000-0000-7000-8000-000000000008",
    "start": "2026-11-17T19:13:00.000Z",
    "paused": false,
    "paused_at": null
  },
  "context": {
    "intent_id": "00000000-0000-7000-8000-000000000008",
    "project": {
      "id": "00000000-0000-7000-8000-000000000003",
      "title": "Offline maps"
    },
    "task": {
      "id": "00000000-0000-7000-8000-000000000008",
      "title": "Draft the offline maps spec"
    },
    "last_change": {
      "text": "Worked 1h 50m",
      "at": "2026-11-17T17:05:00.000Z",
      "from": "time"
    },
    "next_step": {
      "text": "Benchmark tile cache sizes",
      "from": "task",
      "task_id": "00000000-0000-7000-8000-000000000050"
    },
    "open": [
      {
        "id": "00000000-0000-7000-8000-000000000008",
        "title": "Draft the offline maps spec",
        "agent": false,
        "waiting": false,
        "thread": null
      },
      {
        "id": "00000000-0000-7000-8000-000000000050",
        "title": "Benchmark tile cache sizes",
        "agent": true,
        "waiting": false,
        "thread": null
      },
      {
        "id": "00000000-0000-7000-8000-000000000053",
        "title": "Pick a vector tile provider",
        "agent": true,
        "waiting": false,
        "thread": "demo-thread-tiles"
      }
    ],
    "open_count": 3,
    "notes": {
      "page": "projects/offline-maps",
      "outcome": "Download a region's trails and tiles before a hike.",
      "project": null,
      "description": null
    },
    "today_s": 8700,
    "week_hours": 10.583333333333334,
    "threads": [
      {
        "id": "demo-thread-tiles",
        "label": "Pick a vector tile provider"
      }
    ]
  }
}
"""
}
