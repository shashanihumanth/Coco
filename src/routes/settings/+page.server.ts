import packageJson from '../../../package.json';

export function load() {
	return {
		version: packageJson.version
	};
}
