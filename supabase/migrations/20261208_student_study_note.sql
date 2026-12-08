-- Short "Tình trạng học" note per student, shown to teachers (separate from the general note).
alter table official_students
  add column if not exists study_note text check (study_note is null or char_length(study_note) <= 80);
