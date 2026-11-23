-- When the capture should remind the user, as an instant (null = no reminder).
-- Filled by AI processing when the note names a time, editable in the Inbox,
-- and exported to the phone's calendar as an .ics event with an alert.
alter table captures add column remind_at timestamptz;
