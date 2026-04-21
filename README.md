#  AI Prompt Manager

A modern, secure, and responsive web application for managing AI prompts. Built for enterprise use with Google Cloud integration and Firestore database.

## Major Features

- **Library Management**: A list of active prompts that supports quick copying, editing, and sharing. 
- **Version Management**: Track history of prompt changes, compare versions dynamically, and restore previous versions.
- **Prompt Sharing**: Securely share prompts with other users via authenticated email. 
- **Trash Bin & Hard Deletion**: Move prompts to trash bin, restore items, or permanently hard-delete prompts alongside all active underlying prompt versions.
- **Security**: Integrated with Cloud Identity-Aware Proxy (IAP) for secure user authentication.


## Data Model

The application uses two main Firestore collections:

### `prompts`
- `owner` (string): Email of the prompt owner.
- `title` (string): Title of the prompt.
- `content` (string): Current content of the prompt.
- `version` (number): Current version number.
- `sharedWith` (array of strings): Emails of users the prompt is shared with.
- `deleted` (boolean): Soft-delete flag.
- `createdAt` (timestamp): Creation time.
- `updatedAt` (timestamp): Last update time.

### `prompt_versions`
- `promptId` (string): ID of the parent prompt.
- `version` (number): Version number.
- `content` (string): Content at this version.
- `createdAt` (timestamp): Creation time of this version.

## Configuration

The application supports the following environment variables:
- `PROJECT_ID`: Google Cloud Project ID.
- `DEBUG_LOGS`: Toggle `TRUE` to enable Cloud Logging insights on individual user updates logic.

## Deployment

The application is designed to be deployed on Google Cloud Run with IAP Auth.

### Automated Deployment

We provide a shell script to automate the deployment:

1. Open terminal and navigate to the project root.
2. Edit the variables in the deploy.sh script with your project details.
2. Run the script:
   ```bash
   ./deploy/deploy.sh
   ```

### Post-Deployment Steps (Critical)

1. Go to the **Cloud Run** console.
2. Select the `prompt-manager` service.
3. Go to the **Security** tab.
4. Ensure **Identity Aware Proxy (IAP)** is enabled.
5. Click **"Remove access for allUsers"** to prevent public access and enforce IAP authentication.
