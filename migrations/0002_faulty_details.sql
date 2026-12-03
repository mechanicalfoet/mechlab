-- Extra fields of the "Report on Faulty Equipment" form (TAR/FOET/LAB/01), stored as a JSON object:
-- lab_name, ref_no, incident_date, incident_time, urgency, proposed_action, actual_action, reported_by, after_remarks.
ALTER TABLE items ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
