-- Update existing development fixtures only.
UPDATE challenges SET prompt = 'A Caesar cipher shifted each original letter forward by 3. Decode KHOOR. Submit five letters. Capitalization does not matter.'
WHERE id = 'CM02' AND prompt = 'A Caesar cipher shifted each original letter forward by 3. Decode KHOOR. Submit five uppercase letters.';

UPDATE challenges SET prompt = 'The mirror lock reverses character order. Reverse A7K2. Submit four characters. Capitalization does not matter.'
WHERE id = 'CM08' AND prompt = 'The mirror lock reverses character order without changing letter case. Reverse A7K2. Submit four characters.';

UPDATE challenges SET prompt = 'Sort the unique values of [4, 1, 4, 2] in ascending order. Submit comma-separated integers without brackets. Spaces are allowed.'
WHERE id = 'CM09' AND prompt = 'Sort the unique values of [4, 1, 4, 2] in ascending order. Submit comma-separated integers with no spaces or brackets.';

UPDATE challenges SET prompt = 'Only the box whose label is true holds the key. RED: 2+2=5. BLUE: 3*3=9. GREEN: 8<3. Submit the box color. Capitalization does not matter.'
WHERE id = 'CM10' AND prompt = 'Only the box whose label is true holds the key. RED: 2+2=5. BLUE: 3*3=9. GREEN: 8<3. Submit the box color in uppercase.';
