-- Package details (the "Package Details" pop-ups on the Things to Do page)
-- move from static files in public/packages/ to a settings row, so admins
-- can edit them from the dashboard. data maps each package slug to its
-- Markdown text. Existing settings policies apply: public read, admin write.
-- "on conflict do nothing" keeps any edits already made if this is re-run.
insert into public.settings (id, data)
values (
  'package_details',
  jsonb_build_object(
    'hiking-trails-and-waterfalls', $pkg$# Back to Nature: An Expedition  
## Hiking the Wilderness of Knuckles  

### Choose Your Adventure:
- **Knuckles Five Peaks**  
  *Moderate Difficulty* - Approx. 8 Hours  
- **Knuckles Alugal Lena**  
  *Moderate Difficulty* - Approx. 8 Hours  
- **Knuckles 7 Waterfalls**  
  *Difficult* - Approx. 9 Hours  

*(Note: Times depend on your speed.)*

---

### Package Includes:
- **Experienced Guide**: Well-trained, English-speaking guide.  
- **Entrance Ticket**  
- **Transport (if required)**: Tuk-tuk or Jeep back to the villa.  
- **Leech Socks**  
- **Lunch**: Choose between Sri Lankan traditional rice and curry or sandwiches.  
- **Energizer Food Pack**: Includes chocolate, cheese, banana, biscuits, and peanuts.  
- **Refreshing River Bath**  
- **Filtered Water**  
- **Basic First Aid**  

---

### Pricing:
- **Total for One Person (per hike)**: **US$ 85**  
- **Additional Persons**: **US$ 60 per person**  
$pkg$,
    'meemure-village-package', $pkg$# Back to Nature: An Expedition  
## Visit the Traditional Meemure Village  

### Tour Details:
- **Difficulty**: Easy  
- **Duration**: Approx. 10 Hours  

---

### Package Includes:
- **Experienced Guide**: Well-trained, English-speaking guide.  
- **Transport**: Tuk-tuk or Jeep.  
- **Leech Socks**  
- **Lunch**: Choose between Sri Lankan traditional rice and curry or sandwiches.  
- **Tea or Coffee**  
- **Energizer Food Pack**: Includes chocolate, cheese, banana, biscuits, and peanuts.  
- **Refreshing River Bath**  
- **Visit to Corbet's Gap**  
- **Filtered Water**  
- **Basic First Aid**  

---

### Pricing:
- **Total for One Person**: **US$ 95**  
- **Additional Persons**: **US$ 70 per person**  
$pkg$,
    'heeloya-village-package', $pkg$# Back to Nature: An Expedition  
## Visit the Traditional Heel-Oya Village  

### Tour Details:
- **Difficulty**: Moderate  
- **Distance**: 10 km (one way)  
- **Duration**: Approx. 8 Hours  
*(Note: Time depends on your speed.)*

---

### Package Includes:
- **Experienced Guide**: Well-trained, English-speaking guide.  
- **Transport**: Tuk-tuk or Jeep.  
- **Leech Socks**  
- **Lunch**: Choose between Sri Lankan traditional rice and curry or sandwiches.  
- **Tea or Coffee**  
- **Energizer Food Pack**: Includes chocolate, cheese, banana, biscuits, and peanuts.  
- **Refreshing River Bath**  
- **Filtered Water**  
- **Basic First Aid**  

---

### Pricing:
- **Total for One Person**: **US$ 85**  
- **Additional Persons**: **US$ 60 per person**  
$pkg$,
    'corbets-gap-package', $pkg$# Back to Nature: An Expedition  
## Visit the Corbet's Gap Trail via Knuckles Forest  

### Tour Details:
- **Difficulty**: Easy  
- **Distance**: 6 km (one way)  
- **Duration**: Approx. 5 Hours  
*(Note: Time depends on your speed.)*

---

### Package Includes:
- **Experienced Guide**: Well-trained, English-speaking guide.  
- **Leech Socks**  
- **Lunch**: Choose between Sri Lankan traditional rice and curry or sandwiches.  
- **Tea or Coffee**  
- **Energizer Food Pack**: Includes chocolate, cheese, banana, biscuits, and peanuts.  
- **Refreshing River Bath**  
- **Filtered Water**  
- **Basic First Aid**  

---

### Pricing:
- **Total for One Person**: **US$ 70**  
- **Additional Persons**: **US$ 50 per person**  
$pkg$
  )
)
on conflict (id) do nothing;
