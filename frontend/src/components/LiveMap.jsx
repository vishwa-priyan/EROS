import React, { useEffect, useRef, useState } from 'react';

// Global cache for script loading
let apiLoadingPromise = null;

function loadGoogleMapScript(apiKey) {
  if (typeof window !== 'undefined' && window.google && window.google.maps) {
    return Promise.resolve(window.google);
  }
  if (apiLoadingPromise) {
    return apiLoadingPromise;
  }
  apiLoadingPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      resolve(window.google);
    };
    script.onerror = (err) => {
      reject(err);
    };
    document.head.appendChild(script);
  });
  return apiLoadingPromise;
}

const TAMIL_NADU_BOUNDS = {
  north: 13.6,
  south: 8.0,
  west: 75.9,
  east: 80.6
};

const TAMIL_NADU_CENTER = { lat: 11.1271, lng: 78.6569 };

function ensureTamilNaduCoords(location, fallbackLat, fallbackLng) {
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    return { lat: fallbackLat, lng: fallbackLng };
  }
  const inTN = (
    location.lat >= TAMIL_NADU_BOUNDS.south &&
    location.lat <= TAMIL_NADU_BOUNDS.north &&
    location.lng >= TAMIL_NADU_BOUNDS.west &&
    location.lng <= TAMIL_NADU_BOUNDS.east
  );
  if (inTN) {
    return { lat: location.lat, lng: location.lng };
  }
  return { lat: fallbackLat, lng: fallbackLng };
}

const MAP_STYLES = `
  .custom-map-marker {
    position: absolute;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
  }
  .marker-label {
    background: rgba(26, 29, 36, 0.95);
    border: 1px solid rgba(255, 255, 255, 0.15);
    color: #ffffff;
    padding: 3px 8px;
    border-radius: 20px;
    font-size: 10px;
    font-weight: 500;
    white-space: nowrap;
    margin-top: 4px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.6);
    font-family: system-ui, -apple-system, sans-serif;
    backdrop-filter: blur(4px);
  }
`;

function getHTMLMarkerClass(google) {
  if (window.HTMLMarkerClass) return window.HTMLMarkerClass;

  class HTMLMarker extends google.maps.OverlayView {
    constructor(latlng, map, html) {
      super();
      this.latlng = latlng;
      this.html = html;
      this.setMap(map);
    }
    onAdd() {
      this.div = document.createElement('div');
      this.div.className = 'custom-map-marker';
      this.div.innerHTML = this.html;
      const panes = this.getPanes();
      panes.overlayMouseTarget.appendChild(this.div);
    }
    draw() {
      const projection = this.getProjection();
      if (!projection) return;
      const position = projection.fromLatLngToDivPixel(this.latlng);
      if (position) {
        this.div.style.left = position.x + 'px';
        this.div.style.top = position.y + 'px';
      }
    }
    onRemove() {
      if (this.div) {
        this.div.parentNode.removeChild(this.div);
        this.div = null;
      }
    }
    setLatLng(latlng) {
      this.latlng = latlng;
      this.draw();
    }
  }

  window.HTMLMarkerClass = HTMLMarker;
  return HTMLMarker;
}

export default function LiveMap({ userLocation, driverLocation, hospitalLocation, status, workflowStatus, onRouteUpdate }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const userMarkerRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const hospitalMarkerRef = useRef(null);
  const directionsServiceRef = useRef(null);
  const directionsRendererRef = useRef(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const isFirstRouteFitRef = useRef(true);
  const lastWorkflowStatusRef = useRef(workflowStatus);

  useEffect(() => {
    if (lastWorkflowStatusRef.current !== workflowStatus) {
      isFirstRouteFitRef.current = true;
      lastWorkflowStatusRef.current = workflowStatus;
    }
  }, [workflowStatus]);

  // Inject Custom CSS
  useEffect(() => {
    const styleId = 'google-maps-custom-marker-styles';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = MAP_STYLES;
      document.head.appendChild(style);
    }
  }, []);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    loadGoogleMapScript('AIzaSyCeeEoTwaOriLIwKTcAo07QSz7bZh8gQNk').then((google) => {
      if (!mapContainerRef.current) return;

      const centerLoc = ensureTamilNaduCoords(userLocation, TAMIL_NADU_CENTER.lat, TAMIL_NADU_CENTER.lng);

      const map = new google.maps.Map(mapContainerRef.current, {
        center: { lat: centerLoc.lat, lng: centerLoc.lng },
        zoom: userLocation?.lat && ensureTamilNaduCoords(userLocation, 0, 0).lat !== 0 ? 13 : 8,
        restriction: {
          latLngBounds: TAMIL_NADU_BOUNDS,
          strictBounds: true
        },
        zoomControl: true,
        mapTypeControl: false,
        scaleControl: false,
        streetViewControl: false,
        rotateControl: false,
        fullscreenControl: false,
        styles: [
          { elementType: 'geometry', stylers: [{ color: '#1a1d24' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#1a1d24' }] },
          { elementType: 'labels.text.fill', stylers: [{ color: '#747c8c' }] },
          {
            featureType: 'administrative',
            elementType: 'geometry.stroke',
            stylers: [{ color: '#2d3340' }]
          },
          {
            featureType: 'administrative.land_parcel',
            elementType: 'labels.text.fill',
            stylers: [{ color: '#bdbdbd' }]
          },
          {
            featureType: 'poi',
            elementType: 'geometry',
            stylers: [{ color: '#161920' }]
          },
          {
            featureType: 'poi',
            elementType: 'labels.text.fill',
            stylers: [{ color: '#747c8c' }]
          },
          {
            featureType: 'poi.park',
            elementType: 'geometry.fill',
            stylers: [{ color: '#12141a' }]
          },
          {
            featureType: 'road',
            elementType: 'geometry',
            stylers: [{ color: '#252932' }]
          },
          {
            featureType: 'road.arterial',
            elementType: 'geometry',
            stylers: [{ color: '#2b303c' }]
          },
          {
            featureType: 'road.highway',
            elementType: 'geometry',
            stylers: [{ color: '#2e3545' }]
          },
          {
            featureType: 'road.highway.controlled_access',
            elementType: 'geometry',
            stylers: [{ color: '#3e465c' }]
          },
          {
            featureType: 'road.local',
            elementType: 'labels.text.fill',
            stylers: [{ color: '#5a6275' }]
          },
          {
            featureType: 'transit',
            elementType: 'geometry',
            stylers: [{ color: '#2d3340' }]
          },
          {
            featureType: 'water',
            elementType: 'geometry',
            stylers: [{ color: '#0c0d10' }]
          },
          {
            featureType: 'water',
            elementType: 'labels.text.fill',
            stylers: [{ color: '#404654' }]
          }
        ]
      });

      mapRef.current = map;

      const directionsService = new google.maps.DirectionsService();
      const directionsRenderer = new google.maps.DirectionsRenderer({
        suppressMarkers: true,
        preserveViewport: false,
        polylineOptions: {
          strokeColor: '#3b82f6',
          strokeOpacity: 0.8,
          strokeWeight: 6
        }
      });
      directionsRenderer.setMap(map);
      directionsServiceRef.current = directionsService;
      directionsRendererRef.current = directionsRenderer;

      setMapLoaded(true);
    }).catch(err => {
      console.error('Failed to load Google Maps script:', err);
    });

    return () => {
      if (userMarkerRef.current) {
        userMarkerRef.current.setMap(null);
        userMarkerRef.current = null;
      }
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setMap(null);
        driverMarkerRef.current = null;
      }
      if (hospitalMarkerRef.current) {
        hospitalMarkerRef.current.setMap(null);
        hospitalMarkerRef.current = null;
      }
      if (directionsRendererRef.current) {
        directionsRendererRef.current.setMap(null);
        directionsRendererRef.current = null;
      }
      mapRef.current = null;
    };
  }, []);

  // Update user location dynamically
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;

    const isPostPickup = ['picked_up', 'reached_hospital'].includes(workflowStatus);
    if (isPostPickup && status === 'assigned') {
      if (userMarkerRef.current) {
        userMarkerRef.current.setMap(null);
        userMarkerRef.current = null;
      }
      return;
    }

    if (!userLocation?.lat || !userLocation?.lng) return;

    const google = window.google;
    const tnUserLoc = ensureTamilNaduCoords(userLocation, 13.0827, 80.2707);
    const latlng = new google.maps.LatLng(tnUserLoc.lat, tnUserLoc.lng);
    const HTMLMarker = getHTMLMarkerClass(google);

    const userIconHtml = `
      <div class="pulse-marker-wrapper">
        <div class="pulse-marker-center"></div>
        <div class="pulse-marker-ring"></div>
      </div>
      <div class="marker-label">Your Location</div>
    `;

    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng(latlng);
    } else {
      userMarkerRef.current = new HTMLMarker(latlng, mapRef.current, userIconHtml);
    }
  }, [mapLoaded, userLocation, workflowStatus, status]);

  // Update hospital marker dynamically
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;

    const isPostPickup = ['picked_up', 'reached_hospital'].includes(workflowStatus);
    if (!isPostPickup && status === 'assigned') {
      if (hospitalMarkerRef.current) {
        hospitalMarkerRef.current.setMap(null);
        hospitalMarkerRef.current = null;
      }
      return;
    }

    const google = window.google;
    const HTMLMarker = getHTMLMarkerClass(google);

    if (hospitalLocation?.lat && hospitalLocation?.lng) {
      const tnHospLoc = ensureTamilNaduCoords(hospitalLocation, 13.0850, 80.2730);
      const latlng = new google.maps.LatLng(tnHospLoc.lat, tnHospLoc.lng);
      const hospitalIconHtml = `
        <div style="font-size: 22px; filter: drop-shadow(0 0 6px #10b981);">🏥</div>
        <div class="marker-label">ER Destination</div>
      `;

      if (hospitalMarkerRef.current) {
        hospitalMarkerRef.current.setLatLng(latlng);
      } else {
        hospitalMarkerRef.current = new HTMLMarker(latlng, mapRef.current, hospitalIconHtml);
      }
    } else {
      if (hospitalMarkerRef.current) {
        hospitalMarkerRef.current.setMap(null);
        hospitalMarkerRef.current = null;
      }
    }
  }, [mapLoaded, hospitalLocation, workflowStatus, status]);

  // Update driver location, routing, and fit bounds
  useEffect(() => {
    if (!mapLoaded || !mapRef.current || !userLocation?.lat || !userLocation?.lng) return;

    const map = mapRef.current;
    const google = window.google;
    const HTMLMarker = getHTMLMarkerClass(google);

    // 1. Manage driver marker
    if (driverLocation?.lat && driverLocation?.lng) {
      const tnDriverLoc = ensureTamilNaduCoords(driverLocation, 13.0815, 80.2690);
      const latlng = new google.maps.LatLng(tnDriverLoc.lat, tnDriverLoc.lng);
      const driverIconHtml = `
        <div class="ambulance-marker">🚑</div>
        <div class="marker-label">Ambulance</div>
      `;

      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng(latlng);
      } else {
        driverMarkerRef.current = new HTMLMarker(latlng, map, driverIconHtml);
      }
    } else {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setMap(null);
        driverMarkerRef.current = null;
      }
    }

    // 2. Manage routing line
    if (status === 'assigned' && driverLocation?.lat && driverLocation?.lng) {
      try {
        const tnDriverLoc = ensureTamilNaduCoords(driverLocation, 13.0815, 80.2690);
        const tnUserLoc = ensureTamilNaduCoords(userLocation, 13.0827, 80.2707);
        const origin = new google.maps.LatLng(tnDriverLoc.lat, tnDriverLoc.lng);
        let destination;

        const isPostPickup = ['picked_up', 'reached_hospital'].includes(workflowStatus);

        if (isPostPickup && hospitalLocation?.lat && hospitalLocation?.lng) {
          const tnHospLoc = ensureTamilNaduCoords(hospitalLocation, 13.0850, 80.2730);
          destination = new google.maps.LatLng(tnHospLoc.lat, tnHospLoc.lng);
        } else {
          destination = new google.maps.LatLng(tnUserLoc.lat, tnUserLoc.lng);
        }

        if (directionsServiceRef.current && directionsRendererRef.current) {
          directionsRendererRef.current.setMap(map);
          
          directionsRendererRef.current.setOptions({
            preserveViewport: !isFirstRouteFitRef.current
          });

          if (isFirstRouteFitRef.current) {
            isFirstRouteFitRef.current = false;
          }

          directionsServiceRef.current.route(
            {
              origin: origin,
              destination: destination,
              travelMode: google.maps.TravelMode.DRIVING
            },
            (result, statusResult) => {
              if (statusResult === google.maps.DirectionsStatus.OK) {
                directionsRendererRef.current.setDirections(result);
                
                // Extract Leg details and notify callback
                const leg = result.routes[0].legs[0];
                if (onRouteUpdate) {
                  onRouteUpdate({
                    distance: leg.distance.text,
                    duration: leg.duration.text,
                    steps: leg.steps.map(s => s.instructions.replace(/<[^>]*>/g, '')),
                    destinationName: isPostPickup ? 'Hospital' : 'Patient Location'
                  });
                }
              } else {
                console.error('Directions request failed due to ' + statusResult);
              }
            }
          );
        }
      } catch (err) {
        console.error('Failed to create routing line:', err);
      }
    } else {
      if (directionsRendererRef.current) {
        directionsRendererRef.current.setMap(null);
      }
      if (isFirstRouteFitRef.current && userLocation?.lat && userLocation?.lng) {
        const tnUserLoc = ensureTamilNaduCoords(userLocation, 13.0827, 80.2707);
        map.setCenter(new google.maps.LatLng(tnUserLoc.lat, tnUserLoc.lng));
        map.setZoom(13);
        isFirstRouteFitRef.current = false;
      }
    }
  }, [mapLoaded, driverLocation, userLocation, hospitalLocation, status, workflowStatus]);

  return (
    <div style={{ position: 'relative', height: '100%', width: '100%' }}>
      <div 
        ref={mapContainerRef} 
        style={{ height: '100%', width: '100%', borderRadius: '12px', overflow: 'hidden' }}
      />
      {mapLoaded && mapRef.current && (
        <div style={{
          position: 'absolute',
          bottom: '80px',
          right: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          zIndex: 1000
        }}>
          <button
            type="button"
            onClick={() => {
              if (!mapRef.current) return;
              if (status === 'assigned' && driverLocation?.lat && driverLocation?.lng) {
                isFirstRouteFitRef.current = true;
                if (directionsRendererRef.current && directionsRendererRef.current.getDirections()) {
                  directionsRendererRef.current.setOptions({ preserveViewport: false });
                  directionsRendererRef.current.setDirections(directionsRendererRef.current.getDirections());
                }
              } else {
                const google = window.google;
                const loc = driverLocation?.lat ? driverLocation : userLocation;
                if (loc?.lat && loc?.lng) {
                  const tnLoc = ensureTamilNaduCoords(loc, 13.0827, 80.2707);
                  mapRef.current.setCenter(new google.maps.LatLng(tnLoc.lat, tnLoc.lng));
                  mapRef.current.setZoom(13);
                }
              }
            }}
            style={{
              background: 'rgba(26, 29, 36, 0.95)',
              backdropFilter: 'blur(8px)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '45px',
              height: '45px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer',
              boxShadow: '0 4px 15px rgba(0,0,0,0.5)',
              fontSize: '1.2rem',
              fontWeight: '600',
              lineHeight: 1
            }}
            title="Recenter Map"
          >
            ⊙
          </button>
          <button
            type="button"
            onClick={() => {
              if (mapRef.current) {
                const currentZoom = mapRef.current.getZoom();
                mapRef.current.setZoom(currentZoom + 1);
              }
            }}
            style={{
              background: 'rgba(26, 29, 36, 0.95)',
              backdropFilter: 'blur(8px)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '45px',
              height: '45px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer',
              boxShadow: '0 4px 15px rgba(0,0,0,0.5)',
              fontSize: '1.4rem',
              fontWeight: '600',
              lineHeight: 1
            }}
            title="Zoom In"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              if (mapRef.current) {
                const currentZoom = mapRef.current.getZoom();
                mapRef.current.setZoom(currentZoom - 1);
              }
            }}
            style={{
              background: 'rgba(26, 29, 36, 0.95)',
              backdropFilter: 'blur(8px)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '45px',
              height: '45px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer',
              boxShadow: '0 4px 15px rgba(0,0,0,0.5)',
              fontSize: '1.4rem',
              fontWeight: '600',
              lineHeight: 1
            }}
            title="Zoom Out"
          >
            −
          </button>
        </div>
      )}
    </div>
  );
}
