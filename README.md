# URL Shortener on Kubernetes — Complete Setup Guide

## Project structure

    url-shortener/
    ├── app.py                  # Flask app
    ├── Dockerfile
    ├── requirements.txt
    ├── k6-test.js              # stress test
    └── k8s/
        ├── redis.yaml          # Redis Deployment + Service
        ├── flask.yaml          # Flask Deployment + Service
        └── hpa.yaml            # HorizontalPodAutoscaler

---

## Step 1 — Start Minikube and enable metrics-server

    minikube start
    minikube addons enable metrics-server

    # Verify metrics-server is running (wait ~60s after enabling)
    kubectl top nodes

---

## Step 2 — Build the Docker image INSIDE Minikube

This is the key trick — point your terminal's Docker at Minikube's
Docker daemon so K8s can find the image without Docker Hub.

    eval $(minikube docker-env)      # Mac/Linux
    # Windows PowerShell: minikube docker-env | Invoke-Expression

    docker build -t url-shortener:latest .

    # Verify the image is visible to Minikube
    docker images | grep url-shortener

---

## Step 3 — Deploy everything

    kubectl apply -f k8s/redis.yaml
    kubectl apply -f k8s/flask.yaml
    kubectl apply -f k8s/hpa.yaml

    # Watch pods come up (takes ~20s)
    kubectl get pods -w

    # Expected output:
    # redis-xxx          1/1   Running
    # url-shortener-xxx  1/1   Running
    # url-shortener-yyy  1/1   Running  ← 2 replicas

---

## Step 4 — Get the service URL and test it

    # Get the URL (Minikube maps NodePort to your laptop)
    minikube service url-shortener-service --url
    # → http://192.168.49.2:30080  (your IP will differ)

    export BASE_URL=$(minikube service url-shortener-service --url)

    # Shorten a URL
    curl -X POST $BASE_URL/shorten \
      -H "Content-Type: application/json" \
      -d '{"url": "https://kubernetes.io"}'
    # → {"short_code": "aB3xYz", "short_url": "http://.../aB3xYz"}

    # Follow the redirect
    curl -L $BASE_URL/aB3xYz

    # Check health
    curl $BASE_URL/health

    # Check stats
    curl $BASE_URL/stats

---

## Step 5 — Watch HPA in action (open 3 terminals)

    # Terminal 1 — watch pods scale up/down live
    kubectl get pods -w

    # Terminal 2 — watch HPA decisions
    kubectl get hpa url-shortener-hpa -w

    # Terminal 3 — blast traffic with k6
    k6 run --env BASE_URL=$BASE_URL k6-test.js

    # Or with Docker (no k6 install needed):
    docker run --rm -i -e BASE_URL=$BASE_URL grafana/k6 run - < k6-test.js

You will see pods scale from 2 → up to 10 as CPU crosses 50%.
After the test ends, they scale back down to 2 within ~90s.

---

## Step 6 — Break things (K8s self-healing demo)

    # Kill a pod manually — K8s restarts it in <10s
    kubectl delete pod $(kubectl get pods -l app=url-shortener -o name | head -1)
    kubectl get pods -w    # watch it come back

    # Scale manually (overrides HPA temporarily)
    kubectl scale deployment url-shortener --replicas=5
    kubectl get pods       # 5 pods running immediately

    # Force a rollout (zero-downtime redeploy)
    kubectl rollout restart deployment/url-shortener
    kubectl rollout status deployment/url-shortener

    # Rollback if something went wrong
    kubectl rollout undo deployment/url-shortener

---

## Useful commands

    # See resource usage per pod
    kubectl top pods

    # See logs from all url-shortener pods at once
    kubectl logs -l app=url-shortener --tail=50

    # Describe HPA (shows scale events + current CPU)
    kubectl describe hpa url-shortener-hpa

    # Open Minikube visual dashboard
    minikube dashboard

---

## Teardown

    kubectl delete -f k8s/
    minikube stop
