-- Global post formats (plan §4 formats). Carousel needs media/docs (v1.4).
insert into public.formats (key, label, template_prompt, requires_media) values
  ('story', 'Story', 'Tell a short first-person story with a clear turning point and one takeaway.', false),
  ('how-to', 'How-to', 'Teach one practical process in 3-6 concrete steps the reader can apply today.', false),
  ('listicle', 'Listicle', 'A tight numbered list (3-7 items), each item one line plus a short why.', false),
  ('hot-take', 'Hot take', 'State a clear, defensible opinion, give 2-3 reasons, invite respectful disagreement.', false),
  ('lesson', 'Lesson learned', 'Share a mistake or surprise, what changed, and the lesson in one sentence.', false),
  ('build-log', 'Build log', 'Progress update on something being built: what shipped, what broke, what is next.', false),
  ('question', 'Question', 'Open with context in 2-3 lines and ask the audience one specific question.', false),
  ('carousel', 'Carousel (document)', 'Outline 6-8 slides, one idea per slide, for a PDF document post.', true)
on conflict (key) do update set label = excluded.label, template_prompt = excluded.template_prompt, requires_media = excluded.requires_media;
