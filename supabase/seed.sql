-- Optional starter data: a small pharmacy & store catalogue. Safe to run more than once.
insert into products (name, category, unit, price, cost, stock_qty, reorder_level) values
  ('Paracetamol 500mg',       'Medicine',   'Strip',  25,  15, 120, 30),
  ('Amoxicillin 500mg',       'Medicine',   'Strip',  90,  60,  24, 25),
  ('Pantoprazole 40mg',       'Medicine',   'Strip', 110,  72,   8, 20),
  ('Ceftriaxone 1g Injection','Medicine',   'Vial',  145, 100,  40, 15),
  ('Normal Saline 500ml',     'Consumable', 'Bottle', 60,  40,  90, 30),
  ('Surgical Gloves (pair)',  'Consumable', 'Pair',   18,  10, 250, 100),
  ('Disposable Syringe 5ml',  'Consumable', 'Piece',  12,   6,  18, 50),
  ('Sterile Gauze Roll',      'Surgical',   'Roll',   45,  28,  60, 25)
on conflict (name) do nothing;