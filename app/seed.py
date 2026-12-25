from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    City,
    Incident,
    IncidentStatus,
    IncidentType,
    Route,
    TrafficStatus,
    TrafficUpdate,
    User,
    utcnow,
)
from app.security import hash_password


def ensure_admin_user(db: Session) -> User:
    email = settings.admin_email.lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if not user.is_admin:
            user.is_admin = True
            db.add(user)
            db.commit()
            db.refresh(user)
        return user

    user = User(
        full_name="Traffic Administrator",
        email=email,
        hashed_password=hash_password(settings.admin_password),
        is_active=True,
        is_admin=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


SEED_CITIES: list[dict] = [
    {"name": "Nairobi", "country": "Kenya", "timezone": "Africa/Nairobi", "latitude": -1.2921, "longitude": 36.8219},
    {"name": "Mombasa", "country": "Kenya", "timezone": "Africa/Nairobi", "latitude": -4.0435, "longitude": 39.6682},
    {"name": "Kisumu", "country": "Kenya", "timezone": "Africa/Nairobi", "latitude": -0.0917, "longitude": 34.7680},
    {"name": "Kampala", "country": "Uganda", "timezone": "Africa/Kampala", "latitude": 0.3476, "longitude": 32.5825},
    {"name": "Dar es Salaam", "country": "Tanzania", "timezone": "Africa/Dar_es_Salaam", "latitude": -6.7924, "longitude": 39.2083},
    {"name": "Addis Ababa", "country": "Ethiopia", "timezone": "Africa/Addis_Ababa", "latitude": 9.0320, "longitude": 38.7469},
    {"name": "Lagos", "country": "Nigeria", "timezone": "Africa/Lagos", "latitude": 6.5244, "longitude": 3.3792},
    {"name": "Cairo", "country": "Egypt", "timezone": "Africa/Cairo", "latitude": 30.0444, "longitude": 31.2357},
    {"name": "Johannesburg", "country": "South Africa", "timezone": "Africa/Johannesburg", "latitude": -26.2041, "longitude": 28.0473},
    {"name": "Cape Town", "country": "South Africa", "timezone": "Africa/Johannesburg", "latitude": -33.9249, "longitude": 18.4241},
    {"name": "London", "country": "United Kingdom", "timezone": "Europe/London", "latitude": 51.5072, "longitude": -0.1276},
    {"name": "Paris", "country": "France", "timezone": "Europe/Paris", "latitude": 48.8566, "longitude": 2.3522},
    {"name": "Berlin", "country": "Germany", "timezone": "Europe/Berlin", "latitude": 52.5200, "longitude": 13.4050},
    {"name": "Dubai", "country": "United Arab Emirates", "timezone": "Asia/Dubai", "latitude": 25.2048, "longitude": 55.2708},
    {"name": "Nairobi Metropolitan", "country": "Kenya", "timezone": "Africa/Nairobi", "latitude": -1.2921, "longitude": 36.8219},
    {"name": "Mumbai", "country": "India", "timezone": "Asia/Kolkata", "latitude": 19.0760, "longitude": 72.8777},
    {"name": "Delhi", "country": "India", "timezone": "Asia/Kolkata", "latitude": 28.6139, "longitude": 77.2090},
    {"name": "Singapore", "country": "Singapore", "timezone": "Asia/Singapore", "latitude": 1.3521, "longitude": 103.8198},
    {"name": "Tokyo", "country": "Japan", "timezone": "Asia/Tokyo", "latitude": 35.6762, "longitude": 139.6503},
    {"name": "Sydney", "country": "Australia", "timezone": "Australia/Sydney", "latitude": -33.8688, "longitude": 151.2093},
    {"name": "New York", "country": "United States", "timezone": "America/New_York", "latitude": 40.7128, "longitude": -74.0060},
    {"name": "Los Angeles", "country": "United States", "timezone": "America/Los_Angeles", "latitude": 34.0522, "longitude": -118.2437},
    {"name": "Toronto", "country": "Canada", "timezone": "America/Toronto", "latitude": 43.6532, "longitude": -79.3832},
    {"name": "São Paulo", "country": "Brazil", "timezone": "America/Sao_Paulo", "latitude": -23.5505, "longitude": -46.6333},
    {"name": "Mexico City", "country": "Mexico", "timezone": "America/Mexico_City", "latitude": 19.4326, "longitude": -99.1332},
]


def ensure_city_data(db: Session) -> dict[tuple[str, str], City]:
    cities: dict[tuple[str, str], City] = {}
    for item in SEED_CITIES:
        key = (item["name"].lower(), item["country"].lower())
        city = db.scalar(
            select(City).where(
                City.name.ilike(item["name"]),
                City.country.ilike(item["country"]),
            )
        )
        if city is None:
            city = City(**item)
            db.add(city)
            db.flush()
        cities[key] = city
    db.commit()
    return cities


SEED_ROUTES: list[dict] = [
    {"name": "Kenyatta Avenue", "city": "Nairobi", "start_point": "Uhuru Highway", "end_point": "Moi Avenue", "distance_km": 0.8,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 6, "delay_minutes": 3,
                  "description": "Matatu pick-ups and pedestrian crossings are slowing traffic near Kencom.", "minutes_ago": 3}]},
    {"name": "Chiromo Road", "city": "Nairobi", "start_point": "Museum Hill", "end_point": "Westlands Roundabout", "distance_km": 3.5,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 12, "delay_minutes": 2,
                  "description": "Traffic flowing smoothly on Chiromo Road towards Westlands Roundabout.", "minutes_ago": 5}]},
    {"name": "Mombasa Road", "city": "Nairobi", "start_point": "Nyayo Stadium", "end_point": "Mlolongo", "distance_km": 22.5,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 72, "delay_minutes": 35,
                  "description": "Stalled truck near Cabanas has blocked the left lane; long tailbacks toward Mlolongo.", "minutes_ago": 4}]},
    {"name": "Thika Road", "city": "Nairobi", "start_point": "Murang'a Road, Pangani", "end_point": "Ruiru", "distance_km": 20.0,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 55, "delay_minutes": 23,
                  "description": "Heavy congestion around GSU roundabout and Kahawa Sukari.", "minutes_ago": 6}]},
    {"name": "Ngong Road", "city": "Nairobi", "start_point": "Uhuru Highway", "end_point": "Karen Roundabout", "distance_km": 12.8,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 37, "delay_minutes": 11,
                  "description": "Slow movement around Prestige Plaza and Dagoretti Corner.", "minutes_ago": 9}]},
    {"name": "Waiyaki Way", "city": "Nairobi", "start_point": "Museum Hill", "end_point": "James Gichuru Road, ABC Place", "distance_km": 6.0,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 12, "delay_minutes": 2,
                  "description": "Clear flow on Waiyaki Way through Westlands towards ABC Place.", "minutes_ago": 12}]},
    {"name": "Langata Road", "city": "Nairobi", "start_point": "Nyayo Stadium, Uhuru Highway", "end_point": "Bomas, Langata", "distance_km": 10.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 30, "delay_minutes": 10,
                  "description": "Slow traffic approaching Bomas and the Magadi Road junction.", "minutes_ago": 5}]},
    {"name": "Kiambu Road", "city": "Nairobi", "start_point": "Muthaiga", "end_point": "Kiambu Town", "distance_km": 14.0,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 45, "delay_minutes": 18,
                  "description": "Heavy congestion near Ridgeways and the Northern Bypass interchange.", "minutes_ago": 7}]},
    {"name": "Jogoo Road", "city": "Nairobi", "start_point": "Haile Selassie Avenue", "end_point": "Outer Ring Road, Donholm", "distance_km": 7.5,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 35, "delay_minutes": 16,
                  "description": "Heavy traffic around Jogoo Flyover and the Buruburu junction.", "minutes_ago": 4}]},
    {"name": "Limuru Road", "city": "Nairobi", "start_point": "Forest Road, City Park", "end_point": "Limuru Town", "distance_km": 28.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 48, "delay_minutes": 14,
                   "description": "Slow movement past Runda and Two Rivers with foggy conditions uphill.", "minutes_ago": 8}]},
    {"name": "Kangundo Road", "city": "Nairobi", "start_point": "Outer Ring Road", "end_point": "Kamulu", "distance_km": 18.6,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 41, "delay_minutes": 14,
                   "description": "Slow traffic past Kamulu and Ruai with matatu pick-ups along the corridor.", "minutes_ago": 6}]},
    {"name": "Juja Road", "city": "Nairobi", "start_point": "Pangani Police Station Junction", "end_point": "Kariobangi Roundabout / Outer Ring Road", "distance_km": 6.5,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 25, "delay_minutes": 10,
                   "description": "Heavy congestion through Huruma and Kariobangi North towards Outer Ring Road.", "minutes_ago": 4}]},
    {"name": "Forest Road", "city": "Nairobi", "start_point": "Museum Hill", "end_point": "Murang'a Road Junction", "distance_km": 2.8,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 12, "delay_minutes": 4,
                   "description": "Slow traffic on Forest Road between Museum Hill and Murang'a Road Junction.", "minutes_ago": 7}]},
    {"name": "Eastern Bypass", "city": "Nairobi", "start_point": "Ruiru, Thika Road", "end_point": "Athi River, Mombasa Road", "distance_km": 32.0,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 45, "delay_minutes": 4,
                   "description": "Clear flow on the Eastern Bypass between Thika Road and Mombasa Road.", "minutes_ago": 11}]},
    {"name": "Northern Bypass", "city": "Nairobi", "start_point": "Ruaka, Limuru Road", "end_point": "Ruiru, Thika Road", "distance_km": 20.8,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 32, "delay_minutes": 4,
                   "description": "Good traffic flow along the Northern Bypass with minor slowdowns near the Kiambu Road interchange.", "minutes_ago": 9}]},
    {"name": "Southern Bypass", "city": "Nairobi", "start_point": "Kikuyu, Waiyaki Way", "end_point": "Mombasa Road", "distance_km": 28.6,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 50, "delay_minutes": 15,
                   "description": "Slow movement on the Southern Bypass where traffic merges from Langata Road.", "minutes_ago": 5}]},
    {"name": "Moi Avenue", "city": "Nairobi", "start_point": "Haile Selassie Avenue", "end_point": "University Way", "distance_km": 1.2,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 18, "delay_minutes": 10,
                   "description": "Matatu loading and pedestrian crossings are causing heavy delays along Moi Avenue.", "minutes_ago": 3}]},
    {"name": "Haile Selassie Avenue", "city": "Nairobi", "start_point": "Uhuru Highway", "end_point": "Jogoo Road", "distance_km": 2.2,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 22, "delay_minutes": 12,
                   "description": "Heavy traffic on Haile Selassie Avenue near Railways and the Moi Avenue junction.", "minutes_ago": 4}]},
    {"name": "Outer Ring Road", "city": "Nairobi", "start_point": "Allsops, Thika Road", "end_point": "Imara Daima, Mombasa Road", "distance_km": 13.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 32, "delay_minutes": 10,
                   "description": "Slow traffic along Outer Ring Road near the Thika Road and Mombasa Road interchanges.", "minutes_ago": 8}]},
    {"name": "Digo Road", "city": "Mombasa", "start_point": "Makupa Roundabout", "end_point": "Buxton", "distance_km": 3.0,

     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 12, "delay_minutes": 5,
                  "description": "Traffic moving slowly on Digo Road between Makupa Roundabout and Buxton.", "minutes_ago": 6}]},
    {"name": "Kisumu–Nairobi Road", "city": "Kisumu", "start_point": "Kisumu CBD", "end_point": "Ahero", "distance_km": 22.0,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 30, "delay_minutes": 3,
                  "description": "Clear conditions reported on the Kisumu–Nairobi corridor.", "minutes_ago": 10}]},
    {"name": "Jinja Road", "city": "Kampala", "start_point": "Nakawa", "end_point": "City Centre", "distance_km": 5.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 20, "delay_minutes": 8,
                  "description": "Slow traffic on Jinja Road through Lugogo towards the city centre.", "minutes_ago": 6}]},
    {"name": "Ali Hassan Mwinyi Road", "city": "Dar es Salaam", "start_point": "City Centre", "end_point": "Msasani", "distance_km": 7.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 25, "delay_minutes": 10,
                  "description": "Congestion building near the city centre and Oyster Bay.", "minutes_ago": 7}]},
    {"name": "Menelik II Avenue", "city": "Addis Ababa", "start_point": "Piazza", "end_point": "Meskel Square", "distance_km": 2.5,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 10, "delay_minutes": 2,
                  "description": "Light traffic reported along Menelik II Avenue.", "minutes_ago": 11}]},
    {"name": "Third Mainland Bridge", "city": "Lagos", "start_point": "Adeniji Adele, Lagos Island", "end_point": "Oworonshoki, Mainland", "distance_km": 11.8,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 61, "delay_minutes": 32,
                  "description": "Heavy congestion on the bridge and its approaches.", "minutes_ago": 3}]},
    {"name": "Corniche Road", "city": "Cairo", "start_point": "Downtown Cairo", "end_point": "Maadi", "distance_km": 14.6,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 39, "delay_minutes": 15,
                  "description": "Slow traffic along the Nile Corniche in both directions.", "minutes_ago": 9}]},
    {"name": "M1 Highway", "city": "Johannesburg", "start_point": "Johannesburg CBD", "end_point": "Sandton", "distance_km": 18.3,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 52, "delay_minutes": 26,
                  "description": "Heavy congestion on the M1 northbound near Marlboro.", "minutes_ago": 5}]},
    {"name": "N1 Road", "city": "Cape Town", "start_point": "Cape Town CBD", "end_point": "Bellville", "distance_km": 21.7,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 42, "delay_minutes": 17,
                  "description": "Slow traffic near the N1–N2 interchange.", "minutes_ago": 8}]},
    {"name": "A4 Road", "city": "London", "start_point": "Hyde Park Corner", "end_point": "Hammersmith", "distance_km": 5.2,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 22, "delay_minutes": 8,
                  "description": "Steady traffic along the A4 with minor delays near Earl's Court.", "minutes_ago": 6}]},
    {"name": "Boulevard Périphérique", "city": "Paris", "start_point": "Porte de la Chapelle", "end_point": "Porte d'Orléans", "distance_km": 18.4,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 53, "delay_minutes": 25,
                  "description": "Heavy traffic on the eastern section of the ring road via Porte de Bercy.", "minutes_ago": 4}]},
    {"name": "A100", "city": "Berlin", "start_point": "Charlottenburg", "end_point": "Tempelhof", "distance_km": 9.1,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 21, "delay_minutes": 2,
                  "description": "Clear conditions along the A100 city motorway.", "minutes_ago": 12}]},
    {"name": "Sheikh Zayed Road", "city": "Dubai", "start_point": "Downtown Dubai", "end_point": "Dubai Marina", "distance_km": 22.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 43, "delay_minutes": 15,
                  "description": "Slow traffic near the Mall of the Emirates interchange.", "minutes_ago": 6}]},
    {"name": "Western Express Highway", "city": "Mumbai", "start_point": "Bandra", "end_point": "Andheri", "distance_km": 9.0,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 45, "delay_minutes": 22,
                  "description": "Heavy congestion during the evening peak around WEH.", "minutes_ago": 5}]},
    {"name": "Ring Road", "city": "Delhi", "start_point": "Dhaula Kuan", "end_point": "AIIMS", "distance_km": 8.0,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 25, "delay_minutes": 10,
                  "description": "Slow movement along Ring Road between Dhaula Kuan and AIIMS.", "minutes_ago": 7}]},
    {"name": "Pan Island Expressway", "city": "Singapore", "start_point": "Jurong", "end_point": "Tampines", "distance_km": 35.0,
     "updates": [{"status": TrafficStatus.CLEAR, "travel_time_minutes": 45, "delay_minutes": 4,
                  "description": "Clear flow along the Pan Island Expressway.", "minutes_ago": 9}]},
    {"name": "Shuto Expressway", "city": "Tokyo", "start_point": "Shinjuku", "end_point": "Tokyo Station", "distance_km": 8.8,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 25, "delay_minutes": 9,
                  "description": "Moderate congestion on the inner loop around the centre.", "minutes_ago": 6}]},
    {"name": "M4 Western Motorway", "city": "Sydney", "start_point": "Sydney CBD", "end_point": "Parramatta", "distance_km": 24.1,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 44, "delay_minutes": 16,
                  "description": "Slow traffic on the M4 toward Parramatta.", "minutes_ago": 8}]},
    {"name": "FDR Drive", "city": "New York", "start_point": "Lower Manhattan", "end_point": "Harlem", "distance_km": 14.5,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 39, "delay_minutes": 14,
                  "description": "Steady traffic along the FDR with local delays.", "minutes_ago": 5}]},
    {"name": "I-405", "city": "Los Angeles", "start_point": "LAX", "end_point": "Van Nuys", "distance_km": 25.7,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 68, "delay_minutes": 34,
                  "description": "Heavy congestion on the I-405 Sepulveda Pass.", "minutes_ago": 4}]},
    {"name": "Don Valley Parkway", "city": "Toronto", "start_point": "Downtown Toronto", "end_point": "North York", "distance_km": 16.9,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 38, "delay_minutes": 13,
                  "description": "Slow traffic on the DVP northbound.", "minutes_ago": 7}]},
    {"name": "Avenida Paulista", "city": "São Paulo", "start_point": "Bela Vista", "end_point": "Consolação", "distance_km": 2.9,
     "updates": [{"status": TrafficStatus.HEAVY, "travel_time_minutes": 21, "delay_minutes": 12,
                  "description": "Heavy congestion along Avenida Paulista.", "minutes_ago": 5}]},
    {"name": "Paseo de la Reforma", "city": "Mexico City", "start_point": "Cuauhtémoc", "end_point": "Chapultepec", "distance_km": 6.8,
     "updates": [{"status": TrafficStatus.SLOW, "travel_time_minutes": 29, "delay_minutes": 11,
                  "description": "Slow traffic near the Chapultepec junction.", "minutes_ago": 6}]},
]


def ensure_traffic_data(db: Session, cities: dict[tuple[str, str], City] | None = None) -> None:
    cities = cities or ensure_city_data(db)
    city_by_name = {city.name.lower(): city for city in cities.values()}
    now = utcnow()
    existing_routes = {
        (route.name.lower(), route.city.lower()): route
        for route in db.scalars(select(Route)).all()
    }

    for item in SEED_ROUTES:
        key = (item["name"].lower(), item["city"].lower())
        existing = existing_routes.get(key)
        if existing is not None:
            city = city_by_name.get(key[1])
            if city is not None and existing.city_id != city.id:
                existing.city_id = city.id
                db.add(existing)
            continue
        city = city_by_name.get(key[1])
        route = Route(
            name=item["name"],
            city=item["city"],
            city_id=city.id if city else None,
            start_point=item["start_point"],
            end_point=item["end_point"],
            distance_km=item["distance_km"],
        )
        for index, update in enumerate(item["updates"]):
            route.updates.append(
                TrafficUpdate(
                    status=update["status"],
                    travel_time_minutes=update["travel_time_minutes"],
                    delay_minutes=update["delay_minutes"],
                    description=update["description"],
                    updated_at=now - timedelta(minutes=update["minutes_ago"] + index * 45),
                )
            )
        db.add(route)

    db.commit()


SEED_INCIDENTS: list[dict] = [
    {"route_name": "Mombasa Road", "city": "Nairobi", "type": IncidentType.ACCIDENT, "status": IncidentStatus.OPEN,
     "title": "Stalled truck blocks the left lane near Cabanas",
     "description": "Traffic is backed up toward Mlolongo. Use the service lane if possible.",
     "reported_by": "Traffic Command", "minutes_ago": 18},
    {"route_name": "Thika Road", "city": "Nairobi", "type": IncidentType.ROADWORK, "status": IncidentStatus.OPEN,
     "title": "Lane resurfacing near Kahawa Sukari",
     "description": "Two lanes are closed for roadworks; expect long delays during peak hours.",
     "reported_by": "City Works", "minutes_ago": 55},
    {"route_name": "Kenyatta Avenue", "city": "Nairobi", "type": IncidentType.CLOSURE, "status": IncidentStatus.RESOLVED,
     "title": "Avenue closed for city parade",
     "description": "Kenyatta Avenue was closed earlier this morning and has since reopened.",
     "reported_by": "Traffic Command", "minutes_ago": 180},
    {"route_name": "Ngong Road", "city": "Nairobi", "type": IncidentType.FLOOD, "status": IncidentStatus.OPEN,
     "title": "Flooding at Dagoretti Corner",
     "description": "Standing water is making the junction impassable for small cars.",
     "reported_by": "Resident report", "minutes_ago": 32},
    {"route_name": "Jogoo Road", "city": "Nairobi", "type": IncidentType.ACCIDENT, "status": IncidentStatus.OPEN,
     "title": "Multi-vehicle collision near Jogoo Flyover",
     "description": "Two lanes are blocked toward Donholm; expect long delays.",
     "reported_by": "Traffic Command", "minutes_ago": 12},
]


def ensure_incident_data(db: Session) -> None:
    if db.scalar(select(Incident.id).limit(1)) is not None:
        return

    routes = {
        (route.name.lower(), route.city.lower()): route
        for route in db.scalars(select(Route)).all()
    }
    if not routes:
        return

    now = utcnow()
    for item in SEED_INCIDENTS:
        route = routes.get((item["route_name"].lower(), item["city"].lower()))
        if route is None:
            continue
        db.add(
            Incident(
                route_id=route.id,
                type=item["type"],
                status=item["status"],
                title=item["title"],
                description=item["description"],
                reported_by=item["reported_by"],
                created_at=now - timedelta(minutes=item["minutes_ago"]),
            )
        )

    db.commit()
