# Tuntun eval: real visitor questions

Run 2026-12-06T13:55:46.975Z · knowledge base `ae83edde92` · fast model `grok-4.7` · smart model `grok-4.7` · judge `grok-4.7`

| Metric | Value |
|---|---|
| Questions | 47 |
| Correct | 44/47 (93.6%) |
| Answered with zero tokens | 0% |
| Average model cost per answer | $0.010409 |
| Median response time | 7247 ms |
| Prompt tokens served from the provider's cache | 82.3% |

| Topic | Correct |
|---|---|
| real | 44/47 |

## Misses

- **real-2cd6aff9ab** (smart): judge: Gives metro time and airport hours but never applies the early-flight rule (metro cannot serve flights before about 08:00; take taxi or Didi) and refuses to advise on taxi for an 8:30 departure.
  - Q: We are staying close to Jianghan Road metro station and need to catch an 8:30am flight from Wuhan Tianhe Airport. When does the metro start running and how long does it take to the airport? Same for buses. Is taxi the best option, is it easy to find one at 6am and how much should we pay max?
  - A: Line 2 links Jianghan Road (江汉路) with Tianhe Airport in about 50 minutes. [1] At the airport it runs 06:00–23:00 on weekdays and 06:30–23:00 on public holidays; ordinary Saturday and Sunday hours are not on file, so check Amap for the first train from Jianghan Road. [2]  I do not have airport-bus st
- **real-0a9cc91895** (fast): judge: suggests searching 跨境健身, which means cross-border fitness, not CrossFit
  - Q: Are there any Crossfit gyms in Wuhan where I can drop in for 1-2 days/workouts?
  - A: I don’t have any named CrossFit gyms or drop-in rates on file, so I can’t point you to a specific box. Search “CrossFit” or “跨境健身” on Dianping or Amap and filter by the town you’ll be in—Hankou (Jianghan / Jiang’an), Wuchang, or Optics Valley—then message the gym about a 1–2 day drop-in before you g
- **real-09270db577** (smart): judge: Calls the airport–Wuhan Station shuttle a past promotion; facts say the free air-rail shuttle is a standing rule, and official bus routes are omitted.
  - Q: I will be in Wuhan for business in November on my first trip to China and need a hotel within walking distance of a major shopping area or mall. Any comments on Shangri-La Hotel or Ramada Plaza Tian Lu? Are there reliable airport shuttle services?
  - A: Shangri-La Wuhan (武汉香格里拉大酒店) is in Hankou by Hong Kong–Macau Style Street, next to the MixC mall area and 2.4 km from the city center; Dianping rates it 4.8, and the lowest rate shown for the night of Dec 5, 2026 was 636 RMB, which changes daily. [1] The listing notes a 3,000 m² fully equipped fitne

## Knowledge gaps (what to add next)

- **real-2f8a22604b** [airport-transfer, taxi-time]: approx taxi time/fare; airport bus Route 1 (12 RMB) to Hankou
- **real-7f4e20244d** [hotels-area, sights]: 3D2N plan; Line 5 exits B/C; dusk bridge view
- **real-21aab9bf45** [emergency, sights, river-ferry, walking-distance, budget-constraints]: Jianghan Road as the usual walking street; walkable river/ferry steps; cheap or free options
- **real-093ab76e85** [hotels-area, food, bars, live-music, metro]: street-food names, bar prices, station walk time
- **real-ded8ae75f6** [sights, tickets, visa]: dock location, show times, foreigner booking path
- **real-0a9cc91895** [fitness, gyms, crossfit]: named CrossFit boxes and drop-in rates
- **real-4cb3888bde** [public-transport, sights, winter-sports]: station, resort name, bus link, ski season
- **real-3beed3a953** [visa, airport-transfer]: Tianhe 24h interline transit immigration exemption
- **real-7b3b02ab38** [health, vaccination, travel-advice]: 120 and Chinese-operator note; e-scooter/look-both-ways caution
- **real-2cd6aff9ab** [airport-transfer, metro, taxi]: 8:30 vs first train; taxi/Didi for early flights; not every Line 2 train to airport
- **real-d591a686f2** [airport-transfer, metro, transport-cost, time-estimate]: time budget vs 11:25; every-other Line 2 train to the airport; 35 min ride vs 1.5 h T2 door-to-door; taxi/Didi
- **real-a8a8eec657** [airport-transfer, hotels-area, taxi-cost, public-transport]: hotel location, nearest metro, trip-specific taxi fare
- **real-72a120fe12** [sights, visa, airport-transfer]: free 4–48h transit hotel; metro return/last-train buffer
- **real-ff2a30a5c2** [airport-transfer, bus, metro]: Airport Bus Route 2 to Hongshan Square (20 RMB) then Line 2; metro Line 2 to Jiedaokou for Wuhan University; ask Chinese names for the other stops
- **real-fe75f62d2c** [bars, sports-bars, live-tv]: named late-night sports bar open at 00:30
- **real-9a115fd162** [beauty-salons, prices]: named salons and typical prices
- **real-d70100f549** [bus-timetable, intercity-transport]: named stations (Hongji, Gutian) or a concrete bus lookup site/app
- **real-9c61d25dcd** [hotels-area]: named Hankou riverside hotel as fallback
- **real-399510aebb** [printing-services, shopping-area, wuchang]: named print/banner shop or street
- **real-703a38ce1a** [sights, winter-activities]: named venues; Enshi/Shennongjia winter snow and wildlife options
- **real-4852139ebf** [wellness, reflexology, local-recommendations]: named side-street reflexology shop, address, hours, price
- **real-91f5d7ef8f** [sights, tours]: Wuhan–Chengdu rail time and that a same-day return is unrealistic; no local zoo alternative
- **real-09270db577** [hotels-area, airport-transfer]: official airport bus routes/fares; standing free air-rail shuttle
- **real-88fc3c9445** [transport, train, bus, airport-transfer]: station, duration, airport link, Lushan transfer
- **real-388886b8f3** [train-transfer, railway-stations]: inter-station metro if tickets differ; Zhengzhou HS often also Wuhan Station
- **real-59a8528a93** [flights, transport]: direct vs connecting; airport-to-city (Line 2 times/fares)
- **real-f522dc8639** [bus-transport, intercity-transfer]: Hankou–Wudangshan West HSR time; evening bus station; date 30.4.11
- **real-b4bc91abd8** [hotels-area]: named Wudang hotels, websites, town/station
- **real-e89b32d7b8** [sights, family-events, shopping]: named Christmas displays, toy stores, indoor toddler spots, December cold
- **real-a5fd28a986** [train, transport]: approx HSR time and usual departure station (Wuhan Station)
- **real-fbee2ad427** [guides, sights]: named guide or agency; Wuhan–Yichang station; which Christmas date
- **real-d3fee6a895** [transport, sights]: station, ride time, Li Shizhen hall, day-trip fit
- **real-9cf4dc124f** [food, sights, shopping]: Zhaoshi hours, price, address, metro; more mild dishes
- **real-561455debb** [hotels-area]: which Wuhan branch/area; Trip Watch contact
- **real-91d7c8c255** [hotels-area, airport-transfer]: Huangpi/Xinzhou hotels near the airport; no confirmed in-terminal capsule hotel
- **real-1f532d5228** [spas, massage, optic-valley]: named Wuhan massage shops, areas and prices
- **real-68de233f30** [itinerary, food, hotels-area]: Wuhan mild/late-night spots; Shuhe vs Baisha evenings; Guilin-Yangshuo timing
- **real-c8c6e14392** [university-language-program, student-accommodation, living-costs]: HUST campus location and a rough Wuhan student living-cost range
- **real-41e861069e** [bars, sights, events]: named venues, routes, weekend hours
- **real-b0ac62baf7** [sights, history, food]: one-day order, metro/ferry route, rail station, breakfast sell-out, Gude Temple
